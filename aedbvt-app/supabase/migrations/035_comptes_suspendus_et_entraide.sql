begin;

-- 035 : comptes suspendus et retrait des annonces d’entraide.
-- Rien n’est supprimé : on resserre des droits d’écriture et on corrige une règle de lecture.
-- 1. Un compte suspendu ne peut plus s’inscrire, pointer, voter par procuration, se porter candidat,
--    proposer un amendement ni envoyer de demande au Bureau.
drop policy if exists event_reg_self_insert on public.event_registrations;
create policy event_reg_self_insert on public.event_registrations for insert to authenticated
  with check (user_id = auth.uid() and public.is_active_account());

drop policy if exists meeting_att_self_insert on public.meeting_attendance;
create policy meeting_att_self_insert on public.meeting_attendance for insert to authenticated
  with check (user_id = auth.uid() and public.is_active_account());

drop policy if exists assembly_rsvps_self_insert on public.assembly_rsvps;
create policy assembly_rsvps_self_insert on public.assembly_rsvps for insert to authenticated
  with check (user_id = auth.uid() and public.is_active_account());

drop policy if exists assembly_proxies_self_insert on public.assembly_proxies;
create policy assembly_proxies_self_insert on public.assembly_proxies for insert to authenticated
  with check (public.is_active_account() and exists (
    select 1 from public.members m where m.id = assembly_proxies.grantor_member_id and m.profile_id = auth.uid()));

drop policy if exists member_requests_self_insert on public.member_service_requests;
create policy member_requests_self_insert on public.member_service_requests for insert to authenticated
  with check (public.is_active_account() and exists (
    select 1 from public.members m where m.id = member_service_requests.member_id and m.profile_id = auth.uid()));

drop policy if exists candidates_self_insert on public.election_candidates;
create policy candidates_self_insert on public.election_candidates for insert to authenticated
  with check (status = 'pending' and public.is_active_account() and exists (
    select 1 from public.members m where m.id = election_candidates.member_id and m.profile_id = auth.uid() and m.status = 'active'::public.member_status));

drop policy if exists amendments_self_insert on public.governance_amendments;
create policy amendments_self_insert on public.governance_amendments for insert to authenticated
  with check (proposed_by = auth.uid() and public.is_active_account() and public.current_member_id() is not null and status = 'proposed');

-- 2. Entraide : « Retirer » échouait, car l’auteur ne pouvait plus voir sa propre annonce une fois retirée.
--    L’auteur et le Bureau gardent la lecture de leurs annonces retirées ; les autres membres ne les voient pas.
drop policy if exists mutual_aid_read on public.mutual_aid_posts;
create policy mutual_aid_read on public.mutual_aid_posts for select to authenticated
  using (public.is_active_account() and (deleted_at is null or author_id = auth.uid() or public.is_staff()));

drop policy if exists mutual_aid_update on public.mutual_aid_posts;
create policy mutual_aid_update on public.mutual_aid_posts for update to authenticated
  using (public.is_active_account() and (author_id = auth.uid() or public.is_staff()))
  with check (public.is_active_account() and (author_id = auth.uid() or public.is_staff()));

commit;
