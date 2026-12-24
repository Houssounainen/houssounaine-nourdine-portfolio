begin;

-- 036 · Revue de sécurité du 24 décembre 2026
-- À appliquer après accord. Chaque bloc est indépendant et ne modifie aucune donnée existante.


-- 1. Un compte suspendu (profiles.active = false) ne vote plus, ne donne plus procuration
--    et ne propose plus d’amendement : toutes ces fonctions reposent sur current_member_id().
create or replace function public.current_member_id()
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  select m.id
  from public.members m
  join public.profiles p on p.id = m.profile_id
  where m.profile_id = auth.uid() and m.status = 'active' and p.active
  limit 1
$$;

-- 2. Un compte créé hors de l’application (inscription directe auprès de Supabase) reste inactif.
--    L’application active elle-même les comptes qu’elle crée (invitation, adhésion approuvée).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  insert into public.profiles(id, full_name, active)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)), false)
  on conflict (id) do nothing;
  return new;
end $$;

-- 3. Les procurations passent uniquement par set_my_proxy(), qui contrôle l’assemblée et le mandataire.
--    L’insertion directe permettait de créer une procuration déjà « acceptée » et de fausser le quorum.
drop policy if exists assembly_proxies_self_insert on public.assembly_proxies;

-- 4. Un membre crée sa demande en attente, sans réponse ni responsable choisis par lui-même.
drop policy if exists member_requests_self_insert on public.member_service_requests;
create policy member_requests_self_insert on public.member_service_requests
  for insert to authenticated
  with check (
    public.is_active_account()
    and exists (select 1 from public.members m where m.id = member_service_requests.member_id and m.profile_id = auth.uid())
    and status = 'pending' and response is null and assigned_to is null
  );

-- 5. Une publication ne peut pas devenir une « annonce » officielle après coup.
drop policy if exists posts_update on public.community_posts;
create policy posts_update on public.community_posts
  for update to authenticated
  using (public.is_active_account() and (author_id = (select auth.uid()) or public.is_staff()))
  with check (
    public.is_active_account()
    and (author_id = (select auth.uid()) or public.is_staff())
    and (pinned = false or public.is_staff())
    and (category <> 'annonce' or public.is_staff())
  );

-- 6. Un contenu retiré ne peut être remis en ligne que par le staff.
create or replace function public.guard_soft_delete()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if old.deleted_at is not null and new.deleted_at is null and not public.is_staff() then
    raise exception 'Ce contenu a été retiré et ne peut pas être republié.';
  end if;
  return new;
end $$;
revoke all on function public.guard_soft_delete() from public, anon, authenticated;

drop trigger if exists guard_soft_delete on public.community_posts;
create trigger guard_soft_delete before update on public.community_posts for each row execute function public.guard_soft_delete();
drop trigger if exists guard_soft_delete on public.library_items;
create trigger guard_soft_delete before update on public.library_items for each row execute function public.guard_soft_delete();
drop trigger if exists guard_soft_delete on public.market_listings;
create trigger guard_soft_delete before update on public.market_listings for each row execute function public.guard_soft_delete();
drop trigger if exists guard_soft_delete on public.mutual_aid_posts;
create trigger guard_soft_delete before update on public.mutual_aid_posts for each row execute function public.guard_soft_delete();

-- 7. Un scrutin, une motion ou une assemblée ne peut plus être supprimé une fois sorti du brouillon :
--    la suppression effaçait les bulletins en cascade.
create or replace function public.guard_governance_delete()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  v_status text;
begin
  if tg_table_name = 'election_positions' then
    select status into v_status from public.elections where id = old.election_id;
  else
    v_status := old.status;
  end if;
  if coalesce(v_status, 'draft') <> 'draft' then
    raise exception 'Suppression impossible : ce vote a déjà été publié. Annulez-le plutôt.';
  end if;
  return old;
end $$;
revoke all on function public.guard_governance_delete() from public, anon, authenticated;

drop trigger if exists guard_governance_delete on public.elections;
create trigger guard_governance_delete before delete on public.elections for each row execute function public.guard_governance_delete();
drop trigger if exists guard_governance_delete on public.election_positions;
create trigger guard_governance_delete before delete on public.election_positions for each row execute function public.guard_governance_delete();
drop trigger if exists guard_governance_delete on public.motions;
create trigger guard_governance_delete before delete on public.motions for each row execute function public.guard_governance_delete();
drop trigger if exists guard_governance_delete on public.assemblies;
create trigger guard_governance_delete before delete on public.assemblies for each row execute function public.guard_governance_delete();

-- 8. Deux validations simultanées ne peuvent plus dépasser le reste à payer d’une cotisation.
create or replace function public.validate_dues_payment()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  v_cycle public.membership_dues_cycles%rowtype;
  v_due public.member_dues%rowtype;
  v_paid numeric(14,2);
  v_effective numeric(14,2);
begin
  if new.dues_cycle_id is null then
    return new;
  end if;

  select * into v_cycle from public.membership_dues_cycles where id = new.dues_cycle_id;
  if not found then
    raise exception 'Exercice de cotisation introuvable.';
  end if;
  if v_cycle.status <> 'open' then
    raise exception 'Cet exercice de cotisation n’est pas ouvert.';
  end if;

  -- Verrou : une seule validation à la fois pour la cotisation d’un membre.
  select * into v_due from public.member_dues
  where cycle_id = new.dues_cycle_id and member_id = new.member_id
  for update;
  if not found then
    raise exception 'Aucune cotisation n’est attendue pour ce membre sur cet exercice.';
  end if;

  v_effective := greatest(0, v_due.amount_due - v_due.waived_amount);

  select coalesce(sum(amount), 0) into v_paid
  from public.payments
  where member_id = new.member_id and dues_cycle_id = new.dues_cycle_id and status = 'confirmed'
    and id is distinct from new.id;

  if new.status = 'confirmed' and v_paid + new.amount > v_effective then
    raise exception 'Le paiement dépasse le reste à régler pour cet exercice.';
  end if;

  return new;
end $$;

-- 9. Un membre ne peut plus déclarer un second paiement mobile pendant que le premier est vérifié :
--    les paiements déclarés ou en attente de l’opérateur sont déduits du reste à régler.
create or replace function public.start_mobile_payment(p_operator text, p_cycle_id uuid, p_amount numeric, p_phone text, p_channel text default 'manual')
returns public.mobile_payments
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_member public.members%rowtype;
  v_balance numeric(14,2);
  v_pending numeric(14,2);
  v_row public.mobile_payments;
  v_ref text;
begin
  if auth.uid() is null or public.current_role() is null then raise exception 'ACCESS_DENIED' using errcode = '42501'; end if;
  if p_operator not in ('mvola','orange_money','airtel_money') then raise exception 'Opérateur inconnu.'; end if;
  if coalesce(p_channel,'manual') not in ('manual','api') then raise exception 'Canal inconnu.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount) then raise exception 'Montant invalide.'; end if;

  select * into v_member from public.members where profile_id = auth.uid();
  if not found then raise exception 'Votre compte n’est pas encore lié à une fiche membre.'; end if;

  if p_cycle_id is not null then
    select greatest(0, d.amount_due - d.waived_amount - coalesce((
      select sum(p.amount) from public.payments p where p.member_id = d.member_id and p.dues_cycle_id = d.cycle_id and p.status = 'confirmed'), 0))
      into v_balance
    from public.member_dues d join public.membership_dues_cycles c on c.id = d.cycle_id
    where d.cycle_id = p_cycle_id and d.member_id = v_member.id and c.status = 'open';
    if v_balance is null then raise exception 'Aucune cotisation ouverte pour cet exercice.'; end if;

    select coalesce(sum(amount), 0) into v_pending
    from public.mobile_payments
    where member_id = v_member.id and dues_cycle_id = p_cycle_id and status in ('submitted','pending_provider');
    v_balance := greatest(0, v_balance - v_pending);

    if v_balance = 0 and v_pending > 0 then
      raise exception 'Votre paiement de % Ar est en cours de vérification par la trésorerie.', v_pending;
    end if;
    if p_amount > v_balance then raise exception 'Le montant dépasse le reste à régler (% Ar).', v_balance; end if;
  end if;

  if exists (select 1 from public.mobile_payments where profile_id = auth.uid() and status in ('initiated','pending_provider')
             and created_at > now() - interval '2 minutes') then
    raise exception 'Une demande est déjà en cours. Patientez un instant.';
  end if;

  loop
    v_ref := 'AED-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
    exit when not exists (select 1 from public.mobile_payments where reference = v_ref);
  end loop;

  insert into public.mobile_payments(reference, profile_id, member_id, dues_cycle_id, purpose, operator, channel, amount, payer_phone, status)
  values (v_ref, auth.uid(), v_member.id, p_cycle_id, case when p_cycle_id is null then 'donation' else 'dues' end,
          p_operator, coalesce(p_channel,'manual'), p_amount, left(regexp_replace(coalesce(p_phone,''),'[^0-9+]','','g'),30),
          case when p_channel = 'api' then 'pending_provider' else 'initiated' end)
  returning * into v_row;
  return v_row;
end $$;

-- 10. L’annuaire des mandataires n’est visible que des membres actifs.
create or replace function public.list_proxy_eligible_members()
returns table(id uuid, full_name text, member_number text, village text)
language sql
stable
security definer
set search_path to 'public'
as $$
  select m.id, m.full_name, m.member_number, m.village
  from public.members m
  where m.status = 'active' and public.current_member_id() is not null
  order by m.full_name
$$;

-- 11. Fonction de contrôle interne qui n’a pas à être appelée depuis l’API.
--     (refresh_member_due reste exécutable : les triggers de paiement l’appellent avec les droits du trésorier.)
revoke execute on function public.guard_profile_access() from public, anon, authenticated;

commit;
