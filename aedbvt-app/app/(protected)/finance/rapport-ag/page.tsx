import { notFound } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { getPublicSettings } from "@/lib/public-settings";
import { OfficialDocument } from "@/components/official-document";
import { FINANCE_SIGNATORIES, formatAriary, formatDate, getSignatories } from "@/lib/official-documents";

export const metadata = { title: "Rapport financier d’assemblée générale" };
export const dynamic = "force-dynamic";

type LedgerRow = { entry_date: string; source_type: string | null; reference: string | null; label: string | null; income: number | null; expense: number | null; category_id: string | null; account_id: string | null };

const day = (value?: string | null) => String(value || "").slice(0, 10);
const isDay = (value?: string) => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
const pct = (part: number, total: number) => total > 0 ? Math.round((part / total) * 100) + " %" : "—";
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Indian/Antananarivo" });

/**
 * Rapport financier présenté à l’assemblée générale, calculé sur les vraies données :
 * synthèse, recettes et dépenses par catégorie, budget voté et réalisé, trésorerie par compte,
 * cotisations, factures et principales dépenses. Imprimable en A4 et enregistrable en PDF.
 */
export default async function GeneralAssemblyReportPage({ searchParams }: { searchParams: Promise<{ du?: string; au?: string; note?: string }> }) {
  const params = await searchParams;
  const { allowed, supabase } = await getAccessContext("finance_manage");
  if (!allowed) notFound();

  const [{ data: budgets }, { data: categories }, { data: accounts }, settings, signatories] = await Promise.all([
    supabase.from("budget_years").select("id,label,starts_on,ends_on,status").order("starts_on", { ascending: false }),
    supabase.from("finance_categories").select("id,code,name,kind").order("code"),
    supabase.from("cash_accounts").select("id,name,provider,kind,active").order("name"),
    getPublicSettings(),
    getSignatories(supabase, FINANCE_SIGNATORIES),
  ]);

  // Période : celle choisie, sinon l’exercice budgétaire en cours, sinon l’année civile.
  const currentBudget = (budgets || []).find(b => b.starts_on <= today() && b.ends_on >= today()) || budgets?.[0] || null;
  const from = isDay(params.du) ? params.du! : currentBudget?.starts_on || today().slice(0, 4) + "-01-01";
  const to = isDay(params.au) ? params.au! : currentBudget?.ends_on && currentBudget.ends_on < today() ? currentBudget.ends_on : today();
  const note = String(params.note || "").trim().slice(0, 2000);

  // Toutes les écritures (pages de 1000) : le report à nouveau dépend de tout l’historique.
  const ledger: LedgerRow[] = [];
  for (let start = 0; ; start += 1000) {
    const { data } = await supabase.from("finance_ledger").select("entry_date,source_type,reference,label,income,expense,category_id,account_id").lte("entry_date", to + "T23:59:59").order("entry_date").order("id").range(start, start + 999);
    ledger.push(...((data || []) as LedgerRow[]));
    if (!data || data.length < 1000) break;
  }
  const before = ledger.filter(row => day(row.entry_date) < from);
  const period = ledger.filter(row => day(row.entry_date) >= from && day(row.entry_date) <= to);
  const sum = (rows: LedgerRow[], key: "income" | "expense") => rows.reduce((total, row) => total + Number(row[key] || 0), 0);
  const opening = sum(before, "income") - sum(before, "expense");
  const income = sum(period, "income");
  const expense = sum(period, "expense");
  const result = income - expense;
  const closing = opening + result;

  const categoryMap = new Map((categories || []).map(c => [c.id, c]));
  const byCategory = (key: "income" | "expense") => {
    const totals = new Map<string, number>();
    period.filter(row => Number(row[key] || 0) > 0).forEach(row => totals.set(row.category_id || "", (totals.get(row.category_id || "") || 0) + Number(row[key])));
    return [...totals.entries()].map(([id, amount]) => ({ id, name: categoryMap.get(id)?.name || "Non classé", code: categoryMap.get(id)?.code || "", amount })).sort((a, b) => b.amount - a.amount);
  };
  const incomeRows = byCategory("income");
  const expenseRows = byCategory("expense");

  const accountRows = (accounts || []).map(account => {
    const mine = (rows: LedgerRow[]) => rows.filter(row => row.account_id === account.id);
    const start = sum(mine(before), "income") - sum(mine(before), "expense");
    const inflow = sum(mine(period), "income");
    const outflow = sum(mine(period), "expense");
    return { ...account, start, inflow, outflow, end: start + inflow - outflow };
  }).filter(row => row.active || row.start || row.inflow || row.outflow);
  const unassigned = { start: sum(before.filter(r => !r.account_id), "income") - sum(before.filter(r => !r.account_id), "expense"), inflow: sum(period.filter(r => !r.account_id), "income"), outflow: sum(period.filter(r => !r.account_id), "expense") };

  // Budget voté qui couvre la période (le plus récent qui la chevauche).
  const budget = (budgets || []).find(b => b.starts_on <= to && b.ends_on >= from) || null;
  const budgetLines = budget ? (await supabase.from("budget_lines").select("category_id,planned_amount").eq("budget_id", budget.id)).data || [] : [];
  const actualFor = (categoryId: string, kind: string) => period.filter(row => row.category_id === categoryId).reduce((total, row) => total + Number((kind === "income" ? row.income : row.expense) || 0), 0);
  const budgetRows = budgetLines.map(line => {
    const category = categoryMap.get(line.category_id);
    const planned = Number(line.planned_amount || 0);
    const actual = category ? actualFor(category.id, category.kind) : 0;
    return { id: line.category_id, name: category?.name || "Catégorie", code: category?.code || "", kind: category?.kind || "expense", planned, actual };
  }).filter(row => row.planned > 0 || row.actual > 0).sort((a, b) => a.kind.localeCompare(b.kind) || a.code.localeCompare(b.code));
  const budgetIncome = budgetRows.filter(r => r.kind === "income");
  const budgetExpense = budgetRows.filter(r => r.kind !== "income");

  // Cotisations des exercices qui touchent la période.
  const { data: dues } = await supabase.from("member_dues_overview").select("cycle_id,cycle_label,starts_on,ends_on,amount_due,waived_amount,paid_amount,balance,current_status").lte("starts_on", to).gte("ends_on", from);
  const cycles = new Map<string, { label: string; members: number; expected: number; waived: number; paid: number; balance: number; upToDate: number; late: number; exempt: number }>();
  (dues || []).forEach(row => {
    const entry = cycles.get(row.cycle_id) || { label: row.cycle_label, members: 0, expected: 0, waived: 0, paid: 0, balance: 0, upToDate: 0, late: 0, exempt: 0 };
    entry.members += 1;
    entry.expected += Number(row.amount_due || 0);
    entry.waived += Number(row.waived_amount || 0);
    entry.paid += Number(row.paid_amount || 0);
    entry.balance += Number(row.balance || 0);
    if (row.current_status === "paid") entry.upToDate += 1;
    else if (row.current_status === "exempt") entry.exempt += 1;
    else if (row.current_status === "overdue" || row.current_status === "partial") entry.late += 1;
    cycles.set(row.cycle_id, entry);
  });

  // Factures émises sur la période.
  const { data: invoices } = await supabase.from("invoices").select("id,total,status").gte("issued_at", from).lte("issued_at", to).neq("status", "cancelled");
  const invoiceIds = (invoices || []).map(i => i.id);
  const { data: invoicePayments } = invoiceIds.length ? await supabase.from("invoice_payments").select("invoice_id,amount").in("invoice_id", invoiceIds) : { data: [] as { invoice_id: string; amount: number }[] };
  const invoiced = (invoices || []).reduce((total, i) => total + Number(i.total || 0), 0);
  const invoicePaid = (invoicePayments || []).reduce((total, p) => total + Number(p.amount || 0), 0);

  const topExpenses = period.filter(row => Number(row.expense || 0) > 0).sort((a, b) => Number(b.expense) - Number(a.expense)).slice(0, 8);
  const year = to.slice(0, 4);
  const periodLabel = "du " + formatDate(from + "T12:00:00+03:00") + " au " + formatDate(to + "T12:00:00+03:00");

  return <>
    <form className="agr-controls no-print panel" method="get">
      <div><span className="eyebrow">Assemblée générale</span><h2>Rapport financier</h2><p className="muted">Choisissez la période, ajoutez le mot du trésorier si besoin, puis imprimez ou enregistrez en PDF.</p></div>
      <div className="form-two">
        <label>Du<input type="date" name="du" defaultValue={from} required/></label>
        <label>Au<input type="date" name="au" defaultValue={to} required/></label>
      </div>
      <label>Mot du trésorier (facultatif)<textarea name="note" rows={3} defaultValue={note} placeholder="Faits marquants de l’exercice, explications, perspectives…"/></label>
      <button className="button primary">Mettre à jour le rapport</button>
    </form>

    <OfficialDocument
      settings={settings}
      kind="Rapport financier"
      number={"AG-" + year}
      backHref="/finance"
      backLabel="Finances"
      signatories={signatories}
      meta={[{ label: "Période", value: periodLabel }, { label: "Exercice", value: budget?.label || year }]}
    >
      <div className="agr">
        <p className="agr-intro">Rapport présenté à l’assemblée générale de l’{settings.association_name}, établi à partir des écritures enregistrées dans l’application {periodLabel}.</p>

        <section className="agr-section">
          <h3>1. Synthèse</h3>
          <div className="agr-kpis">
            <div><small>Solde au début</small><b>{formatAriary(opening)}</b></div>
            <div><small>Recettes</small><b className="agr-in">{formatAriary(income)}</b></div>
            <div><small>Dépenses</small><b className="agr-out">{formatAriary(expense)}</b></div>
            <div><small>{result >= 0 ? "Excédent" : "Déficit"}</small><b className={result >= 0 ? "agr-in" : "agr-out"}>{formatAriary(result)}</b></div>
            <div className="agr-kpi-strong"><small>Solde à la fin</small><b>{formatAriary(closing)}</b></div>
          </div>
          <p className="agr-text">Sur la période, l’association a encaissé {formatAriary(income)} et dépensé {formatAriary(expense)}, soit {result >= 0 ? "un excédent" : "un déficit"} de {formatAriary(Math.abs(result))}. La trésorerie passe de {formatAriary(opening)} à {formatAriary(closing)}.</p>
        </section>

        <section className="agr-section agr-two">
          <div>
            <h3>2. Recettes par catégorie</h3>
            <table className="agr-table"><thead><tr><th>Catégorie</th><th className="num">Montant</th><th className="num">Part</th></tr></thead>
              <tbody>{incomeRows.map(row => <tr key={row.id || "none"}><td>{row.name}</td><td className="num">{formatAriary(row.amount)}</td><td className="num">{pct(row.amount, income)}</td></tr>)}{!incomeRows.length && <tr><td colSpan={3} className="agr-empty">Aucune recette sur la période.</td></tr>}</tbody>
              <tfoot><tr><td>Total</td><td className="num">{formatAriary(income)}</td><td/></tr></tfoot></table>
          </div>
          <div>
            <h3>3. Dépenses par catégorie</h3>
            <table className="agr-table"><thead><tr><th>Catégorie</th><th className="num">Montant</th><th className="num">Part</th></tr></thead>
              <tbody>{expenseRows.map(row => <tr key={row.id || "none"}><td>{row.name}</td><td className="num">{formatAriary(row.amount)}</td><td className="num">{pct(row.amount, expense)}</td></tr>)}{!expenseRows.length && <tr><td colSpan={3} className="agr-empty">Aucune dépense sur la période.</td></tr>}</tbody>
              <tfoot><tr><td>Total</td><td className="num">{formatAriary(expense)}</td><td/></tr></tfoot></table>
          </div>
        </section>

        <section className="agr-section">
          <h3>4. Budget voté et réalisé{budget ? " · " + budget.label : ""}</h3>
          {budgetRows.length ? <table className="agr-table">
            <thead><tr><th>Poste</th><th className="num">Prévu</th><th className="num">Réalisé</th><th className="num">Écart</th><th className="num">Taux</th></tr></thead>
            <tbody>
              {budgetIncome.length > 0 && <tr className="agr-group"><td colSpan={5}>Recettes</td></tr>}
              {budgetIncome.map(row => <tr key={row.id}><td>{row.name}</td><td className="num">{formatAriary(row.planned)}</td><td className="num">{formatAriary(row.actual)}</td><td className="num">{formatAriary(row.actual - row.planned)}</td><td className="num">{pct(row.actual, row.planned)}</td></tr>)}
              {budgetExpense.length > 0 && <tr className="agr-group"><td colSpan={5}>Dépenses</td></tr>}
              {budgetExpense.map(row => <tr key={row.id}><td>{row.name}</td><td className="num">{formatAriary(row.planned)}</td><td className="num">{formatAriary(row.actual)}</td><td className="num">{formatAriary(row.planned - row.actual)}</td><td className="num">{pct(row.actual, row.planned)}</td></tr>)}
            </tbody>
          </table> : <p className="agr-text agr-empty">Aucun budget voté ne couvre cette période.</p>}
          {budgetRows.length > 0 && <p className="agr-note">Écart des recettes : réalisé moins prévu. Écart des dépenses : prévu moins réalisé (positif = économie).</p>}
        </section>

        <section className="agr-section">
          <h3>5. Trésorerie par compte</h3>
          <table className="agr-table">
            <thead><tr><th>Compte</th><th className="num">Début</th><th className="num">Entrées</th><th className="num">Sorties</th><th className="num">Fin</th></tr></thead>
            <tbody>
              {accountRows.map(row => <tr key={row.id}><td>{row.name}{row.provider ? <small> · {row.provider}</small> : null}</td><td className="num">{formatAriary(row.start)}</td><td className="num">{formatAriary(row.inflow)}</td><td className="num">{formatAriary(row.outflow)}</td><td className="num"><b>{formatAriary(row.end)}</b></td></tr>)}
              {(unassigned.start || unassigned.inflow || unassigned.outflow) ? <tr><td>Sans compte précisé</td><td className="num">{formatAriary(unassigned.start)}</td><td className="num">{formatAriary(unassigned.inflow)}</td><td className="num">{formatAriary(unassigned.outflow)}</td><td className="num"><b>{formatAriary(unassigned.start + unassigned.inflow - unassigned.outflow)}</b></td></tr> : null}
            </tbody>
            <tfoot><tr><td>Total</td><td className="num">{formatAriary(opening)}</td><td className="num">{formatAriary(income)}</td><td className="num">{formatAriary(expense)}</td><td className="num">{formatAriary(closing)}</td></tr></tfoot>
          </table>
        </section>

        <section className="agr-section">
          <h3>6. Cotisations des membres</h3>
          {cycles.size ? <table className="agr-table">
            <thead><tr><th>Exercice</th><th className="num">Membres</th><th className="num">Attendu</th><th className="num">Encaissé</th><th className="num">Reste</th><th className="num">Taux</th></tr></thead>
            <tbody>{[...cycles.entries()].map(([id, c]) => <tr key={id}><td>{c.label}<small> · {c.upToDate} à jour, {c.late} en retard{c.exempt ? ", " + c.exempt + (c.exempt > 1 ? " exonérés" : " exonéré") : ""}</small></td><td className="num">{c.members}</td><td className="num">{formatAriary(c.expected - c.waived)}</td><td className="num">{formatAriary(c.paid)}</td><td className="num">{formatAriary(c.balance)}</td><td className="num">{pct(c.paid, c.expected - c.waived)}</td></tr>)}</tbody>
          </table> : <p className="agr-text agr-empty">Aucun exercice de cotisation sur cette période.</p>}
        </section>

        <section className="agr-section agr-two">
          <div>
            <h3>7. Factures émises</h3>
            <table className="agr-table"><tbody>
              <tr><td>Nombre de factures</td><td className="num">{invoices?.length || 0}</td></tr>
              <tr><td>Montant facturé</td><td className="num">{formatAriary(invoiced)}</td></tr>
              <tr><td>Montant réglé</td><td className="num">{formatAriary(invoicePaid)}</td></tr>
              <tr><td>Reste à encaisser</td><td className="num"><b>{formatAriary(Math.max(0, invoiced - invoicePaid))}</b></td></tr>
            </tbody></table>
          </div>
          <div>
            <h3>8. Principales dépenses</h3>
            <table className="agr-table"><tbody>
              {topExpenses.map((row, index) => <tr key={index}><td>{new Date(day(row.entry_date) + "T12:00:00").toLocaleDateString("fr-FR",{timeZone:"Indian/Antananarivo"})} · {row.label || row.reference || "Dépense"}</td><td className="num">{formatAriary(Number(row.expense))}</td></tr>)}
              {!topExpenses.length && <tr><td className="agr-empty">Aucune dépense sur la période.</td></tr>}
            </tbody></table>
          </div>
        </section>

        {note && <section className="agr-section">
          <h3>Mot du trésorier</h3>
          <p className="agr-text agr-quote">{note}</p>
        </section>}

        <p className="agr-note">Montants en ariary. Les chiffres reprennent les cotisations confirmées, les règlements de factures, les apports des partenaires et les dépenses enregistrés dans l’application. Chaque modification est conservée dans l’historique des changements.</p>
      </div>
    </OfficialDocument>
  </>;
}
