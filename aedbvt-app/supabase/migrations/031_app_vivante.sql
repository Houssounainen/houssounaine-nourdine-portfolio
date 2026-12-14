begin;

-- 031 · Une application vivante pour les membres
-- 1) Les réunions publiées deviennent visibles par tous les comptes actifs
--    (jusqu’ici seuls le bureau et l’administration pouvaient les lire).
drop policy if exists meetings_read on public.meetings;
create policy meetings_read on public.meetings
  for select to authenticated
  using (published or public.is_staff());

-- 2) Mises à jour en direct : les changements de ces tables sont diffusés aux
--    applications ouvertes. Chaque membre ne reçoit que les lignes qu’il a le droit
--    de lire (mêmes règles de sécurité que l’application).
do $$
declare t text;
begin
  foreach t in array array[
    'events','meetings','announcements','articles','community_posts','community_post_comments',
    'library_items','market_listings','governance_documents','organization_positions','operational_tasks',
    'assemblies','elections','motions','membership_dues_cycles','member_dues','payments','internal_notifications'
  ] loop
    if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

commit;
