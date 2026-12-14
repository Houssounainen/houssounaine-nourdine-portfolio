begin;

-- Garde-fou des rôles : seul l’administrateur peut changer le rôle ou l’état (actif / désactivé) d’un compte.
-- Avant, n’importe quel membre du Bureau, trésorier ou secrétaire pouvait le faire directement dans la base,
-- y compris se donner lui-même le rôle d’administrateur.
-- Les opérations du serveur (clé de service, sans utilisateur connecté) restent permises.
create or replace function public.guard_profile_access()
returns trigger
language plpgsql
security definer
set search_path=public
as $$
begin
  if (new.role is distinct from old.role or new.active is distinct from old.active)
     and auth.uid() is not null
     and coalesce(public.current_role()::text,'')<>'admin' then
    raise exception 'Seul l''administrateur peut changer un rôle ou un accès.' using errcode='42501';
  end if;
  return new;
end $$;

drop trigger if exists guard_profile_access on public.profiles;
create trigger guard_profile_access
before update on public.profiles
for each row execute function public.guard_profile_access();

commit;
