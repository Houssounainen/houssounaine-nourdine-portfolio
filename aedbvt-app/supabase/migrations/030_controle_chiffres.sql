begin;

-- 030 · Contrôle des chiffres par l’administrateur
-- 1) L’administrateur peut supprimer un paiement de cotisation (les autres rôles
--    l’annulent seulement). Le trigger refresh_due_after_payment recalcule la cotisation
--    du membre, et le grand livre (vue finance_ledger) se met à jour tout seul.
-- 2) Une facture payée peut repasser à « émise » quand ses règlements ne couvrent plus
--    le total (après correction ou suppression d’un règlement par l’administrateur).
--    Le reste du verrou est conservé : une facture avec règlement ne peut toujours pas
--    être annulée, et une facture payée ne change pas d’état autrement.
-- Toutes ces opérations restent inscrites au journal d’audit (audit_row).

drop policy if exists payments_admin_delete on public.payments;
create policy payments_admin_delete on public.payments
  for delete to authenticated
  using (public.current_role() = 'admin');

create or replace function public.guard_invoice_status_update()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if new.status='cancelled' and old.status is distinct from 'cancelled'
     and exists(select 1 from public.invoice_payments where invoice_id=old.id) then
    raise exception 'Une facture ayant un règlement ne peut pas être annulée.';
  end if;
  if old.status='paid' and new.status is distinct from old.status then
    if new.status='issued'
       and coalesce((select sum(amount) from public.invoice_payments where invoice_id=old.id),0) < old.total then
      return new;
    end if;
    raise exception 'Une facture payée est verrouillée.';
  end if;
  return new;
end $function$;

commit;
