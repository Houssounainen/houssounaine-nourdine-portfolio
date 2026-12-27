begin;

-- 039 · Messages vocaux, dans les conversations privées et le salon général.
-- Migration additive : trois colonnes facultatives et un espace de fichiers privé.
-- Aucun message existant n'est modifié ni supprimé.

-- 1. Colonnes -----------------------------------------------------------------
alter table public.direct_messages
  add column if not exists audio_path text,
  add column if not exists audio_seconds smallint,
  add column if not exists audio_peaks smallint[];
alter table public.chat_messages
  add column if not exists audio_path text,
  add column if not exists audio_seconds smallint,
  add column if not exists audio_peaks smallint[];

-- Un vocal pointe toujours vers le dossier de son auteur, et dure trois minutes au plus.
alter table public.direct_messages add constraint direct_message_audio_valid check (
  (audio_path is null and audio_seconds is null and audio_peaks is null)
  or (audio_path is not null and audio_seconds is not null
      and starts_with(audio_path, author_id::text || '/dm/' || conversation_id::text || '/')
      and char_length(audio_path) <= 200 and position('..' in audio_path) = 0
      and audio_seconds between 1 and 180 and coalesce(cardinality(audio_peaks), 0) <= 60)
);
alter table public.chat_messages add constraint chat_message_audio_valid check (
  (audio_path is null and audio_seconds is null and audio_peaks is null)
  or (audio_path is not null and audio_seconds is not null
      and starts_with(audio_path, author_id::text || '/chat/')
      and char_length(audio_path) <= 200 and position('..' in audio_path) = 0
      and audio_seconds between 1 and 180 and coalesce(cardinality(audio_peaks), 0) <= 60)
);
create index if not exists chat_messages_audio_idx on public.chat_messages (audio_path) where audio_path is not null;

grant insert (audio_path, audio_seconds, audio_peaks) on public.direct_messages to authenticated;
grant insert (audio_path, audio_seconds, audio_peaks) on public.chat_messages to authenticated;

-- 2. Retrait d'un message du salon : le vocal est détaché en même temps que le texte.
-- Même fonction que dans 20260923040432_group_chat.sql, avec les trois colonnes audio en plus.
create or replace function aedbvt_chat_private.prepare_message()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or public.current_role() is null then
    raise exception 'CHAT_ACCESS_DENIED' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    -- Serializes concurrent sends by the same person, including multiple tabs.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('aedbvt-chat:' || actor::text, 0));
    if exists (
      select 1 from public.chat_messages
      where author_id = actor and created_at > clock_timestamp() - interval '2 seconds'
    ) then
      raise exception 'CHAT_RATE_LIMIT';
    end if;
    new.author_id := actor;
    select coalesce(nullif(btrim(full_name), ''), 'Membre AEDBVT') into new.author_name
      from public.profiles where id = actor and active = true;
    new.body := btrim(new.body, E' \t\n\r');
    new.created_at := date_trunc('milliseconds', clock_timestamp());
    new.deleted_at := null;
  else
    if new.id is distinct from old.id or new.author_id is distinct from old.author_id
      or new.author_name is distinct from old.author_name or new.created_at is distinct from old.created_at
      or new.body is distinct from old.body
      or new.audio_path is distinct from old.audio_path or new.audio_seconds is distinct from old.audio_seconds
      or new.audio_peaks is distinct from old.audio_peaks
      or old.deleted_at is not null or new.deleted_at is null then
      raise exception 'CHAT_IMMUTABLE_MESSAGE' using errcode = '42501';
    end if;
    new.body := '';
    new.audio_path := null;
    new.audio_seconds := null;
    new.audio_peaks := null;
    new.deleted_at := clock_timestamp();
  end if;
  return new;
end;
$$;

-- 3. Fichiers : espace privé, audio seulement, 3 Mo au plus -------------------
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('voice-messages', 'voice-messages', false, 3145728, array['audio/webm', 'audio/mp4', 'audio/ogg'])
on conflict (id) do nothing;

-- Envoi : dans son propre dossier, et pour un message privé dans une conversation dont on fait partie.
create policy voice_messages_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'voice-messages' and public.is_active_account()
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (
    (storage.foldername(name))[2] = 'chat'
    or ((storage.foldername(name))[2] = 'dm' and exists (
      select 1 from public.direct_conversations c
      where c.id::text = (storage.foldername(name))[3] and (select auth.uid()) in (c.member_a, c.member_b)
    ))
  )
);

-- Écoute : les deux participants d'une conversation privée ; tous les membres actifs pour le salon,
-- tant que le message n'a pas été retiré. L'administrateur n'a aucun accès particulier.
create policy voice_messages_read on storage.objects for select to authenticated
using (
  bucket_id = 'voice-messages' and public.is_active_account()
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or ((storage.foldername(name))[2] = 'dm' and exists (
      select 1 from public.direct_conversations c
      where c.id::text = (storage.foldername(name))[3] and (select auth.uid()) in (c.member_a, c.member_b)
    ))
    or ((storage.foldername(name))[2] = 'chat' and exists (
      select 1 from public.chat_messages m where m.audio_path = name and m.deleted_at is null
    ))
  )
);

create policy voice_messages_remove on storage.objects for delete to authenticated
using (bucket_id = 'voice-messages' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
