begin;

-- Identité de l’association : cachet et signatures du Bureau.
-- Fichiers privés : lisibles uniquement par les comptes connectés (via liens signés),
-- modifiables uniquement par l’administrateur. Les chemins sont rangés dans app_settings (clé brand_assets).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('branding', 'branding', false, 2097152, array['image/png','image/webp','image/jpeg'])
on conflict (id) do nothing;

create policy branding_read on storage.objects for select to authenticated
using (bucket_id = 'branding' and public.is_active_account());

create policy branding_admin_insert on storage.objects for insert to authenticated
with check (bucket_id = 'branding' and public.current_role() = 'admin');

create policy branding_admin_update on storage.objects for update to authenticated
using (bucket_id = 'branding' and public.current_role() = 'admin')
with check (bucket_id = 'branding' and public.current_role() = 'admin');

create policy branding_admin_delete on storage.objects for delete to authenticated
using (bucket_id = 'branding' and public.current_role() = 'admin');

commit;
