begin;

-- 034 · Vie des membres : présence par QR, sondages, anniversaires, entraide, relances automatiques.
-- Additif uniquement : aucune table ni donnée existante n'est modifiée ou supprimée
-- (seules deux colonnes facultatives sont ajoutées à public.members).

-- ───────────────────────── 1. Présence par QR ─────────────────────────
create table if not exists public.attendance_checkins (
  id uuid primary key default gen_random_uuid(),
  target_kind text not null check (target_kind in ('event','meeting')),
  target_id uuid not null,
  member_id uuid not null references public.members(id) on delete cascade,
  method text not null default 'qr' check (method in ('qr','manuel')),
  checked_in_at timestamptz not null default now(),
  checked_in_by uuid references public.profiles(id) on delete set null,
  unique (target_kind, target_id, member_id)
);
create index if not exists attendance_checkins_target_idx on public.attendance_checkins(target_kind, target_id);
alter table public.attendance_checkins enable row level security;
revoke all on table public.attendance_checkins from anon, authenticated;
grant select, insert, delete on table public.attendance_checkins to authenticated;
drop policy if exists attendance_staff_all on public.attendance_checkins;
create policy attendance_staff_all on public.attendance_checkins for all to authenticated
  using (public.is_staff()) with check (public.is_staff() and checked_in_by = auth.uid());
drop policy if exists attendance_self_read on public.attendance_checkins;
create policy attendance_self_read on public.attendance_checkins for select to authenticated
  using (exists (select 1 from public.members m where m.id = member_id and m.profile_id = auth.uid()));

-- Le QR de la carte contient le jeton de vérification : le Bureau pointe sans voir les autres fiches.
create or replace function public.check_in_member(p_kind text, p_target uuid, p_token uuid, p_member uuid default null, p_method text default 'qr')
returns table(member_id uuid, full_name text, member_number text, status text, already boolean)
language plpgsql security definer set search_path = public as $$
declare v_member public.members%rowtype; v_inserted int;
begin
  if not public.is_staff() then raise exception 'Réservé au Bureau'; end if;
  if p_kind not in ('event','meeting') then raise exception 'Type inconnu'; end if;
  if p_kind = 'event' and not exists (select 1 from public.events e where e.id = p_target) then raise exception 'Événement introuvable'; end if;
  if p_kind = 'meeting' and not exists (select 1 from public.meetings x where x.id = p_target) then raise exception 'Réunion introuvable'; end if;
  if p_token is not null then
    select * into v_member from public.members m where m.verification_token = p_token;
  else
    select * into v_member from public.members m where m.id = p_member;
  end if;
  if v_member.id is null then raise exception 'Carte inconnue'; end if;
  insert into public.attendance_checkins(target_kind, target_id, member_id, method, checked_in_by)
  values (p_kind, p_target, v_member.id, case when p_method = 'manuel' then 'manuel' else 'qr' end, auth.uid())
  on conflict on constraint attendance_checkins_target_kind_target_id_member_id_key do nothing;
  get diagnostics v_inserted = row_count;
  return query select v_member.id, v_member.full_name, v_member.member_number, v_member.status::text, v_inserted = 0;
end $$;
revoke all on function public.check_in_member(text, uuid, uuid, uuid, text) from public, anon;
grant execute on function public.check_in_member(text, uuid, uuid, uuid, text) to authenticated;

-- ───────────────────────── 2. Sondages ─────────────────────────
create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(question) between 3 and 240),
  details text check (details is null or char_length(details) <= 1000),
  multiple boolean not null default false,
  closes_at timestamptz,
  closed_at timestamptz,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 120),
  position int not null default 0
);
create table if not exists public.poll_votes (
  poll_id uuid not null references public.polls(id) on delete cascade,
  option_id uuid not null references public.poll_options(id) on delete cascade,
  voter_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (option_id, voter_id)
);
create index if not exists poll_votes_poll_idx on public.poll_votes(poll_id);
alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;
revoke all on table public.polls, public.poll_options, public.poll_votes from anon, authenticated;
grant select, insert, update, delete on table public.polls, public.poll_options to authenticated;
grant select on table public.poll_votes to authenticated;
drop policy if exists polls_read on public.polls;
create policy polls_read on public.polls for select to authenticated using (public.is_active_account());
drop policy if exists polls_staff_write on public.polls;
create policy polls_staff_write on public.polls for all to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists poll_options_read on public.poll_options;
create policy poll_options_read on public.poll_options for select to authenticated using (public.is_active_account());
drop policy if exists poll_options_staff_write on public.poll_options;
create policy poll_options_staff_write on public.poll_options for all to authenticated using (public.is_staff()) with check (public.is_staff());
-- Vote secret : chacun ne voit que ses propres choix ; les totaux passent par poll_results().
drop policy if exists poll_votes_self_read on public.poll_votes;
create policy poll_votes_self_read on public.poll_votes for select to authenticated using (voter_id = auth.uid());

create or replace function public.cast_poll_vote(p_poll uuid, p_options uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare v_poll public.polls%rowtype; v_count int;
begin
  if auth.uid() is null or not public.is_active_account() then raise exception 'Compte inactif'; end if;
  select * into v_poll from public.polls where id = p_poll;
  if v_poll.id is null then raise exception 'Sondage introuvable'; end if;
  if v_poll.closed_at is not null or (v_poll.closes_at is not null and v_poll.closes_at <= now()) then raise exception 'Sondage clos'; end if;
  select count(*) into v_count from public.poll_options where poll_id = p_poll and id = any(coalesce(p_options, '{}'));
  if v_count <> coalesce(array_length(p_options, 1), 0) then raise exception 'Choix invalide'; end if;
  if not v_poll.multiple and v_count > 1 then raise exception 'Un seul choix possible'; end if;
  delete from public.poll_votes where poll_id = p_poll and voter_id = auth.uid();
  insert into public.poll_votes(poll_id, option_id, voter_id) select p_poll, unnest(p_options), auth.uid();
end $$;
revoke all on function public.cast_poll_vote(uuid, uuid[]) from public, anon;
grant execute on function public.cast_poll_vote(uuid, uuid[]) to authenticated;

create or replace function public.poll_results()
returns table(poll_id uuid, option_id uuid, votes bigint, voters bigint)
language sql stable security definer set search_path = public as $$
  select o.poll_id, o.id, count(v.voter_id),
         (select count(distinct v2.voter_id) from public.poll_votes v2 where v2.poll_id = o.poll_id)
  from public.poll_options o left join public.poll_votes v on v.option_id = o.id
  where public.is_active_account()
  group by o.poll_id, o.id
$$;
revoke all on function public.poll_results() from public, anon;
grant execute on function public.poll_results() to authenticated;

-- ───────────────────────── 3. Anniversaires ─────────────────────────
alter table public.members add column if not exists birth_date date;
alter table public.members add column if not exists birthday_visible boolean not null default true;

create or replace function public.set_my_birthday(p_birth_date date, p_visible boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_birth_date is not null and (p_birth_date > current_date or p_birth_date < date '1940-01-01') then raise exception 'Date invalide'; end if;
  update public.members set birth_date = p_birth_date, birthday_visible = coalesce(p_visible, true) where profile_id = auth.uid();
end $$;
revoke all on function public.set_my_birthday(date, boolean) from public, anon;
grant execute on function public.set_my_birthday(date, boolean) to authenticated;

-- Jour et mois seulement : l'année de naissance reste privée.
-- Un 29 février est fêté le 28 les années non bissextiles (règle de l'addition d'années en Postgres).
create or replace function public.upcoming_birthdays(p_days int default 7)
returns table(member_id uuid, profile_id uuid, full_name text, day int, month int, in_days int)
language sql stable security definer set search_path = public as $$
  with t as (select (now() at time zone 'Indian/Antananarivo')::date as d),
  c as (
    select m.id, m.profile_id, m.full_name, m.birth_date,
      (m.birth_date + make_interval(years => (extract(year from t.d) - extract(year from m.birth_date))::int))::date as this_year,
      t.d
    from public.members m cross join t
    where m.birth_date is not null and m.birthday_visible and m.status::text = 'active'
  ),
  n as (
    select c.*, case when c.this_year >= c.d then c.this_year
      else (c.birth_date + make_interval(years => (extract(year from c.d) - extract(year from c.birth_date))::int + 1))::date end as next_date
    from c
  )
  select n.id, n.profile_id, n.full_name, extract(day from n.birth_date)::int, extract(month from n.birth_date)::int, (n.next_date - n.d)::int
  from n
  where public.is_active_account() and (n.next_date - n.d) between 0 and greatest(0, least(p_days, 60))
  order by 6, 3
$$;
revoke all on function public.upcoming_birthdays(int) from public, anon;
grant execute on function public.upcoming_birthdays(int) to authenticated;

-- ───────────────────────── 4. Entraide ─────────────────────────
create table if not exists public.mutual_aid_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('tutorat','logement','stage','emploi','objet','autre')),
  intent text not null check (intent in ('offre','demande')),
  title text not null check (char_length(title) between 3 and 120),
  body text check (body is null or char_length(body) <= 2000),
  location text check (location is null or char_length(location) <= 120),
  status text not null default 'ouvert' check (status in ('ouvert','pourvu')),
  expires_at timestamptz not null default now() + interval '60 days',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists mutual_aid_posts_recent_idx on public.mutual_aid_posts(created_at desc) where deleted_at is null;
alter table public.mutual_aid_posts enable row level security;
revoke all on table public.mutual_aid_posts from anon, authenticated;
grant select, insert, update on table public.mutual_aid_posts to authenticated;
drop policy if exists mutual_aid_read on public.mutual_aid_posts;
create policy mutual_aid_read on public.mutual_aid_posts for select to authenticated using (public.is_active_account() and deleted_at is null);
drop policy if exists mutual_aid_insert on public.mutual_aid_posts;
create policy mutual_aid_insert on public.mutual_aid_posts for insert to authenticated with check (author_id = auth.uid() and public.is_active_account());
drop policy if exists mutual_aid_update on public.mutual_aid_posts;
create policy mutual_aid_update on public.mutual_aid_posts for update to authenticated
  using (author_id = auth.uid() or public.is_staff()) with check (author_id = auth.uid() or public.is_staff());

-- ───────────────────────── 5. Relances automatiques de cotisation ─────────────────────────
insert into public.app_settings(key, value) values ('dues_auto_reminders', 'false'::jsonb) on conflict (key) do nothing;

create or replace function public.set_dues_auto_reminders(p_enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_finance() then raise exception 'Réservé aux finances'; end if;
  insert into public.app_settings(key, value, updated_at) values ('dues_auto_reminders', to_jsonb(coalesce(p_enabled, false)), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
revoke all on function public.set_dues_auto_reminders(boolean) from public, anon;
grant execute on function public.set_dues_auto_reminders(boolean) to authenticated;

commit;
