begin;

-- 038 · Votes, procurations et scores de jeux (revue du 24 décembre 2026, suite)

-- 1. Candidatures figées pendant et après le vote.
--    Avant : le Bureau pouvait retirer ou refuser un candidat pendant le scrutin, et un candidat
--    pouvait se retirer, ce qui faussait les voix déjà données. Pour corriger une erreur, on annule le scrutin.
create or replace function public.guard_candidate_change()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_status text;
  v_position uuid := coalesce(new.position_id, old.position_id);
begin
  select e.status into v_status
  from public.election_positions p join public.elections e on e.id = p.election_id
  where p.id = v_position;
  if v_status in ('open', 'closed') then
    raise exception 'Les candidatures ne peuvent plus changer pendant ou après le vote. Annulez le scrutin pour corriger une erreur.';
  end if;
  if tg_op = 'UPDATE' and new.position_id is distinct from old.position_id then
    raise exception 'Une candidature ne peut pas changer de poste.';
  end if;
  return coalesce(new, old);
end $$;
revoke all on function public.guard_candidate_change() from public, anon, authenticated;

drop trigger if exists guard_candidate_change on public.election_candidates;
create trigger guard_candidate_change before insert or update or delete on public.election_candidates
  for each row execute function public.guard_candidate_change();

-- 2. Procurations : un mandataire porte au plus 2 procurations par assemblée,
--    et quelqu’un qui a donné sa procuration ne peut pas en recevoir (pas de chaîne).
create or replace function public.set_my_proxy(p_assembly_id uuid, p_holder_member_id uuid)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  grantor uuid;
  result_id uuid;
  assembly_status text;
  held integer;
  max_held constant integer := 2;
begin
  grantor := public.current_member_id();
  if grantor is null then
    raise exception 'Adhésion active requise.';
  end if;
  if grantor = p_holder_member_id then
    raise exception 'Vous ne pouvez pas vous donner procuration à vous-même.';
  end if;
  if not exists(select 1 from public.members where id = p_holder_member_id and status = 'active') then
    raise exception 'Mandataire invalide.';
  end if;

  select status into assembly_status from public.assemblies where id = p_assembly_id for update;
  if assembly_status is null or assembly_status not in ('published', 'open') then
    raise exception 'Les procurations ne sont pas ouvertes pour cette assemblée.';
  end if;

  if exists(select 1 from public.assembly_proxies
            where assembly_id = p_assembly_id and grantor_member_id = p_holder_member_id and status <> 'rejected') then
    raise exception 'Ce membre a lui-même donné sa procuration : choisissez un autre mandataire.';
  end if;
  if exists(select 1 from public.assembly_proxies
            where assembly_id = p_assembly_id and holder_member_id = grantor and status <> 'rejected') then
    raise exception 'Vous portez déjà une procuration pour cette assemblée : vous ne pouvez pas donner la vôtre.';
  end if;

  select count(*) into held from public.assembly_proxies
  where assembly_id = p_assembly_id and holder_member_id = p_holder_member_id
    and status <> 'rejected' and grantor_member_id <> grantor;
  if held >= max_held then
    raise exception 'Ce mandataire porte déjà % procurations pour cette assemblée.', max_held;
  end if;

  insert into public.assembly_proxies(assembly_id, grantor_member_id, holder_member_id, status, updated_at)
  values(p_assembly_id, grantor, p_holder_member_id, 'pending', now())
  on conflict(assembly_id, grantor_member_id) do update
    set holder_member_id = excluded.holder_member_id, status = 'pending', updated_at = now()
  returning id into result_id;

  return result_id;
end $$;

-- 3. Scores de jeux : date du jour fixée par la base (heure de Madagascar)
--    et au plus 30 scores par jeu et par jour, pour garder un classement honnête.
create or replace function public.guard_game_score()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  new.played_on := (now() at time zone 'Indian/Antananarivo')::date;
  if (select count(*) from public.game_scores
      where author_id = new.author_id and game = new.game and played_on = new.played_on) >= 30 then
    raise exception 'Limite de 30 parties enregistrées par jour pour ce jeu.';
  end if;
  return new;
end $$;
revoke all on function public.guard_game_score() from public, anon, authenticated;

-- « z_ » : passe après stamp_author (les déclencheurs tournent par ordre alphabétique).
drop trigger if exists z_guard_game_score on public.game_scores;
create trigger z_guard_game_score before insert on public.game_scores
  for each row execute function public.guard_game_score();

commit;
