begin;

-- Transparence financière : tous les membres actifs voient les comptes de l’association,
-- uniquement sous forme de totaux. Aucune ligne nominative n’en sort : ni qui a payé,
-- ni le libellé des dépenses, ni les montants d’un autre membre. Les tables restent
-- protégées par leurs règles d’accès habituelles (bureau et trésorier).
create or replace function public.finance_transparency()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
  today date := (now() at time zone 'Indian/Antananarivo')::date;
  budget record;
begin
  if auth.uid() is null or (public.current_member_id() is null and not public.is_staff()) then
    raise exception 'Réservé aux membres actifs' using errcode = '42501';
  end if;

  select b.id, b.label, b.starts_on, b.ends_on, b.status into budget
  from public.budget_years b
  where b.status in ('approved','closed')
  order by (b.starts_on <= today and b.ends_on >= today) desc, b.starts_on desc
  limit 1;

  select jsonb_build_object(
    'generated_at', now(),
    'totals', (
      select jsonb_build_object(
        'income', coalesce(sum(l.income),0),
        'expense', coalesce(sum(l.expense),0),
        'balance', coalesce(sum(l.income),0) - coalesce(sum(l.expense),0),
        'dues', coalesce(sum(l.income) filter (where l.source_type = 'member_payment'),0),
        'partners', coalesce(sum(l.income) filter (where l.source_type = 'partner_receipt'),0),
        'invoices', coalesce(sum(l.income) filter (where l.source_type = 'invoice_payment'),0),
        'last_entry', max(l.entry_date)
      ) from public.finance_ledger l
    ),
    'accounts', coalesce((
      select jsonb_agg(jsonb_build_object('name', a.name, 'kind', a.kind, 'balance', a.balance) order by a.name)
      from (
        select ca.name, ca.kind,
          coalesce(sum(l.income),0) - coalesce(sum(l.expense),0) as balance
        from public.cash_accounts ca
        left join public.finance_ledger l on l.account_id = ca.id
        where ca.active
        group by ca.id, ca.name, ca.kind
      ) a
    ), '[]'::jsonb),
    'unassigned_balance', (
      select coalesce(sum(l.income),0) - coalesce(sum(l.expense),0)
      from public.finance_ledger l
      where l.account_id is null
    ),
    'by_category', coalesce((
      select jsonb_agg(jsonb_build_object('name', c.name, 'kind', c.kind, 'amount', c.amount) order by c.kind, c.amount desc)
      from (
        select coalesce(fc.name, case when sum(l.income) > 0 then 'Autres recettes' else 'Autres dépenses' end) as name,
          case when sum(l.income) > 0 then 'income' else 'expense' end as kind,
          coalesce(sum(l.income),0) + coalesce(sum(l.expense),0) as amount
        from public.finance_ledger l
        left join public.finance_categories fc on fc.id = l.category_id
        group by fc.id, fc.name, (l.income > 0)
        having coalesce(sum(l.income),0) + coalesce(sum(l.expense),0) > 0
      ) c
    ), '[]'::jsonb),
    'months', coalesce((
      select jsonb_agg(jsonb_build_object('month', m.month, 'income', m.income, 'expense', m.expense) order by m.month)
      from (
        select to_char(date_trunc('month', l.entry_date), 'YYYY-MM') as month,
          coalesce(sum(l.income),0) as income, coalesce(sum(l.expense),0) as expense
        from public.finance_ledger l
        where l.entry_date >= (date_trunc('month', today) - interval '11 months')::date
        group by 1
      ) m
    ), '[]'::jsonb),
    'dues_cycles', coalesce((
      select jsonb_agg(jsonb_build_object('label', d.label, 'status', d.status, 'due_on', d.due_on, 'collected', d.collected) order by d.starts_on desc)
      from (
        select cy.label, cy.status, cy.due_on, cy.starts_on,
          coalesce((select sum(md.paid_amount) from public.member_dues md where md.cycle_id = cy.id),0) as collected
        from public.membership_dues_cycles cy
        order by cy.starts_on desc
        limit 5
      ) d
    ), '[]'::jsonb),
    'budget', case when budget.id is null then null else jsonb_build_object(
      'label', budget.label,
      'starts_on', budget.starts_on,
      'ends_on', budget.ends_on,
      'status', budget.status,
      'lines', coalesce((
        select jsonb_agg(jsonb_build_object('name', x.name, 'kind', x.kind, 'planned', x.planned, 'actual', x.actual) order by x.kind desc, x.name)
        from (
          select fc.name, fc.kind, bl.planned_amount as planned,
            coalesce((
              select case when fc.kind = 'income' then sum(l.income) else sum(l.expense) end
              from public.finance_ledger l
              where l.category_id = fc.id and l.entry_date between budget.starts_on and budget.ends_on
            ),0) as actual
          from public.budget_lines bl
          join public.finance_categories fc on fc.id = bl.category_id
          where bl.budget_id = budget.id
        ) x
      ), '[]'::jsonb)
    ) end
  ) into result;

  return result;
end;
$$;

revoke all on function public.finance_transparency() from public, anon;
grant execute on function public.finance_transparency() to authenticated;

comment on function public.finance_transparency() is
  'Totaux financiers de l’association pour tous les membres actifs, sans aucune donnée nominative.';

commit;
