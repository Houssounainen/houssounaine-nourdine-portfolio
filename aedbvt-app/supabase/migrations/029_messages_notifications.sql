begin;

-- 029 · Messages privés entre membres et notifications des nouveautés.
-- Migration additive : aucune donnée existante n'est modifiée ni supprimée.
-- La seule modification d'objet existant est l'élargissement de la liste des
-- types autorisés de internal_notifications (on ajoute des valeurs, on n'en retire aucune)
-- et l'ajout de trois préférences (colonnes avec valeur par défaut).

create schema if not exists aedbvt_dm_private;
revoke all on schema aedbvt_dm_private from public, anon, authenticated;

-- 1. Conversations privées à deux --------------------------------------------
create table public.direct_conversations (
  id uuid primary key default gen_random_uuid(),
  member_a uuid not null references public.profiles(id) on delete cascade,
  member_b uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  constraint direct_conversations_ordered check (member_a < member_b),
  constraint direct_conversations_pair unique (member_a, member_b)
);
create index direct_conversations_member_b_idx on public.direct_conversations (member_b);
create index direct_conversations_recent_idx on public.direct_conversations (last_message_at desc nulls last);

create table public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.direct_conversations(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default clock_timestamp(),
  read_at timestamptz,
  constraint direct_message_body_length check (char_length(body) between 1 and 2000)
);
create index direct_messages_history_idx on public.direct_messages (conversation_id, created_at desc);
create index direct_messages_author_time_idx on public.direct_messages (author_id, created_at desc);
create index direct_messages_unread_idx on public.direct_messages (conversation_id) where read_at is null;

alter table public.direct_conversations enable row level security;
alter table public.direct_messages enable row level security;
revoke all on public.direct_conversations, public.direct_messages from public, anon, authenticated;
grant select on public.direct_conversations, public.direct_messages to authenticated;
grant insert (conversation_id, body) on public.direct_messages to authenticated;
-- Aucun droit de modification ou de suppression direct : la lecture est marquée
-- par une fonction qui ne touche qu'aux messages reçus par l'appelant.

-- Seuls les deux participants voient la conversation, l'administrateur compris.
create policy direct_conversations_participants_read on public.direct_conversations
for select to authenticated
using ((select public.current_role()) is not null and (select auth.uid()) in (member_a, member_b));

create policy direct_messages_participants_read on public.direct_messages
for select to authenticated
using (
  (select public.current_role()) is not null
  and exists (
    select 1 from public.direct_conversations c
    where c.id = conversation_id and (select auth.uid()) in (c.member_a, c.member_b)
  )
);

create policy direct_messages_participants_send on public.direct_messages
for insert to authenticated
with check (
  (select public.current_role()) is not null
  and author_id = (select auth.uid())
  and exists (
    select 1 from public.direct_conversations c
    where c.id = conversation_id and (select auth.uid()) in (c.member_a, c.member_b)
  )
);

-- Prépare chaque message avec les droits de l'appelant (jamais en administrateur).
create function aedbvt_dm_private.prepare_message()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or public.current_role() is null then
    raise exception 'DM_ACCESS_DENIED' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('aedbvt-dm:' || actor::text, 0));
  if exists (
    select 1 from public.direct_messages
    where author_id = actor and created_at > clock_timestamp() - interval '1 second'
  ) then
    raise exception 'DM_RATE_LIMIT';
  end if;
  new.author_id := actor;
  new.body := btrim(new.body, E' \t\n\r');
  new.created_at := date_trunc('milliseconds', clock_timestamp());
  new.read_at := null;
  return new;
end;
$$;
revoke all on function aedbvt_dm_private.prepare_message() from public, anon, authenticated;
create trigger prepare_direct_message before insert on public.direct_messages
for each row execute function aedbvt_dm_private.prepare_message();

-- Après l'envoi : date de dernier message et notification au destinataire.
-- La notification ne contient jamais le texte du message.
create function aedbvt_dm_private.after_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  conv public.direct_conversations;
  recipient uuid;
  sender_name text;
  link text;
begin
  update public.direct_conversations set last_message_at = new.created_at
    where id = new.conversation_id returning * into conv;
  recipient := case when conv.member_a = new.author_id then conv.member_b else conv.member_a end;
  select coalesce(nullif(btrim(full_name), ''), 'Un membre') into sender_name
    from public.profiles where id = new.author_id;
  link := '/messages/' || new.conversation_id::text;

  -- Une seule alerte non lue par conversation : on la remet en haut au lieu d'en empiler.
  update public.internal_notifications
     set created_at = now(), title = 'Nouveau message de ' || sender_name
   where recipient_id = recipient and href = link and read_at is null;
  if not found then
    insert into public.internal_notifications (recipient_id, kind, title, message, href)
    values (recipient, 'message', 'Nouveau message de ' || sender_name,
            'Ouvrez la conversation pour lire le message.', link);
  end if;
  return null;
end;
$$;
revoke all on function aedbvt_dm_private.after_message() from public, anon, authenticated;
create trigger after_direct_message after insert on public.direct_messages
for each row execute function aedbvt_dm_private.after_message();

-- Ouvre (ou retrouve) la conversation avec un autre membre actif.
create function public.start_direct_conversation(p_other uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  a uuid;
  b uuid;
  conv_id uuid;
begin
  if me is null or public.current_role() is null then
    raise exception 'DM_ACCESS_DENIED' using errcode = '42501';
  end if;
  if p_other is null or p_other = me then
    raise exception 'DM_INVALID_RECIPIENT';
  end if;
  if not exists (select 1 from public.profiles where id = p_other and active = true) then
    raise exception 'DM_RECIPIENT_INACTIVE';
  end if;
  a := least(me, p_other);
  b := greatest(me, p_other);
  insert into public.direct_conversations (member_a, member_b) values (a, b)
    on conflict (member_a, member_b) do nothing;
  select id into conv_id from public.direct_conversations where member_a = a and member_b = b;
  return conv_id;
end;
$$;
revoke all on function public.start_direct_conversation(uuid) from public, anon;
grant execute on function public.start_direct_conversation(uuid) to authenticated;

-- Marque comme lus les messages reçus dans une conversation, et son alerte.
create function public.mark_direct_conversation_read(p_conversation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null or public.current_role() is null then return; end if;
  if not exists (
    select 1 from public.direct_conversations
    where id = p_conversation and me in (member_a, member_b)
  ) then return; end if;
  update public.direct_messages set read_at = now()
   where conversation_id = p_conversation and author_id <> me and read_at is null;
  update public.internal_notifications set read_at = now()
   where recipient_id = me and href = '/messages/' || p_conversation::text and read_at is null;
end;
$$;
revoke all on function public.mark_direct_conversation_read(uuid) from public, anon;
grant execute on function public.mark_direct_conversation_read(uuid) to authenticated;

-- Le temps réel respecte les règles de lecture ci-dessus.
alter publication supabase_realtime add table public.direct_messages;

-- 2. Types d'alertes et préférences -------------------------------------------
alter table public.internal_notifications drop constraint internal_notifications_kind_check;
alter table public.internal_notifications add constraint internal_notifications_kind_check
  check (kind in ('info','task','deadline','decision','warning','message','post','article','announcement'));

alter table public.notification_preferences
  add column if not exists messages boolean not null default true,
  add column if not exists community boolean not null default true,
  add column if not exists email boolean not null default true;

-- 3. Alerte à chaque nouveauté pour tous les membres actifs --------------------
create function aedbvt_dm_private.notify_members(
  p_kind text, p_title text, p_message text, p_href text, p_exclude uuid, p_preference text
) returns void language sql security definer set search_path = '' as $$
  insert into public.internal_notifications (recipient_id, kind, title, message, href)
  select p.id, p_kind, left(p_title, 160), nullif(left(p_message, 220), ''), p_href
    from public.profiles p
    left join public.notification_preferences np on np.profile_id = p.id
   where p.active = true
     and p.id is distinct from p_exclude
     and case p_preference
           when 'announcements' then coalesce(np.announcements, true)
           when 'community' then coalesce(np.community, true)
           else true
         end;
$$;
revoke all on function aedbvt_dm_private.notify_members(text, text, text, text, uuid, text) from public, anon, authenticated;

create function aedbvt_dm_private.on_announcement()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.published_at is not null then
    perform aedbvt_dm_private.notify_members('announcement', 'Nouvelle annonce : ' || new.title,
      new.message, '/announcements', new.created_by, 'announcements');
  end if;
  return null;
end;
$$;
revoke all on function aedbvt_dm_private.on_announcement() from public, anon, authenticated;
create trigger notify_new_announcement after insert on public.announcements
for each row execute function aedbvt_dm_private.on_announcement();

create function aedbvt_dm_private.on_article()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' and new.notify_on_publish
     and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    perform aedbvt_dm_private.notify_members('article', 'Nouvel article : ' || new.title,
      coalesce(new.excerpt, 'Une nouvelle actualité vient d’être publiée.'),
      '/news/' || new.slug, coalesce(new.published_by, new.author_id), 'announcements');
  end if;
  return null;
end;
$$;
revoke all on function aedbvt_dm_private.on_article() from public, anon, authenticated;
create trigger notify_published_article after insert or update of status on public.articles
for each row execute function aedbvt_dm_private.on_article();

create function aedbvt_dm_private.on_post()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is null then
    perform aedbvt_dm_private.notify_members('post',
      coalesce(nullif(btrim(new.author_name), ''), 'Un membre') || ' a publié',
      coalesce(nullif(btrim(new.body), ''), 'Nouvelle photo partagée.'),
      '/community#post-' || new.id::text, new.author_id, 'community');
  end if;
  return null;
end;
$$;
revoke all on function aedbvt_dm_private.on_post() from public, anon, authenticated;
create trigger notify_new_post after insert on public.community_posts
for each row execute function aedbvt_dm_private.on_post();

commit;
