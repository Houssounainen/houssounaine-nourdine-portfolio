import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/access";
import { UiIcon } from "@/components/ui-icon";
import { PageIcon } from "@/components/manage/page-icon";
import "@/app/manage.css";
import "@/app/bilan.css";

export const metadata = { title: "Bilan financier" };
export const dynamic = "force-dynamic";

type Summary = {
  generated_at: string;
  totals: { income: number; expense: number; balance: number; dues: number; partners: number; invoices: number; last_entry: string | null };
  accounts: { name: string; kind: string; balance: number }[];
  unassigned_balance: number;
  by_category: { name: string; kind: "income" | "expense"; amount: number }[];
  months: { month: string; income: number; expense: number }[];
  dues_cycles: { label: string; status: string; due_on: string | null; collected: number }[];
  budget: null | { label: string; starts_on: string; ends_on: string; status: string; lines: { name: string; kind: "income" | "expense"; planned: number; actual: number }[] };
};

const TZ = "Indian/Antananarivo";
const fmt = (value: number) => Math.round(Number(value || 0)).toLocaleString("fr-FR") + " Ar";
const pct = (part: number, total: number) => total > 0 ? Math.min(100, Math.round((part / total) * 100)) : 0;
const day = (value?: string | null) => value ? new Date(value.length <= 10 ? value + "T12:00:00" : value).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: TZ }) : "—";
const monthLabel = (value: string) => new Date(value + "-15T12:00:00").toLocaleDateString("fr-FR", { month: "short", year: "2-digit", timeZone: TZ }).replace(".", "");
const accountKinds: Record<string, string> = { cash: "Espèces", bank: "Banque", mobile_money: "Mobile money", mobile: "Mobile money" };
const cycleStatus: Record<string, string> = { open: "En cours", closed: "Clôturé", draft: "En préparation" };
const dueStatus: Record<string, string> = { due: "À régler", partial: "Paiement partiel", paid: "À jour", overdue: "En retard", exempt: "Exonéré" };

/**
 * Bilan financier ouvert à tous les membres : uniquement des totaux calculés par la base
 * (fonction finance_transparency), jamais le détail nominatif des paiements des autres.
 * Le membre retrouve en bas de page son propre compte, lu avec ses droits habituels.
 */
export default async function FinancialOverviewPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: profile }, { data: member }, summaryResult] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).single(),
    supabase.from("members").select("id").eq("profile_id", user.id).eq("status", "active").maybeSingle(),
    supabase.rpc("finance_transparency"),
  ]);
  const manager = can(profile?.role, "finance_manage");
  const summary = (summaryResult.data || null) as Summary | null;

  const [{ data: myPayments }, { data: myDues }] = member ? await Promise.all([
    supabase.from("payments").select("amount").eq("member_id", member.id).eq("status", "confirmed"),
    supabase.from("member_dues_overview").select("cycle_label,cycle_status,due_on,amount_due,waived_amount,paid_amount,balance,current_status,starts_on").eq("member_id", member.id).order("starts_on", { ascending: false }),
  ]) : [{ data: null }, { data: null }];
  const myTotal = (myPayments || []).reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const myBalance = (myDues || []).reduce((sum, row: any) => sum + Number(row.balance || 0), 0);

  if (!summary) {
    return <section className="page manage-page">
      <header className="page-header"><div><PageIcon href="/bilan" icon="chart"/><h1>Bilan financier</h1></div></header>
      <article className="panel warning"><h2>Bilan indisponible</h2><p>{summaryResult.error?.code === "42501" ? "Le bilan financier est réservé aux membres actifs de l’association." : "Le bilan n’a pas pu être chargé. Réessayez dans un instant."}</p></article>
    </section>;
  }

  const { totals } = summary;
  const incomes = summary.by_category.filter(row => row.kind === "income");
  const expenses = summary.by_category.filter(row => row.kind === "expense");
  const monthMax = Math.max(1, ...summary.months.map(m => Math.max(Number(m.income), Number(m.expense))));
  const budget = summary.budget;
  const budgetIncome = budget?.lines.filter(l => l.kind === "income") || [];
  const budgetExpense = budget?.lines.filter(l => l.kind === "expense") || [];
  const accounts = [...summary.accounts];
  if (Number(summary.unassigned_balance) !== 0) accounts.push({ name: "Non rattaché à un compte", kind: "", balance: summary.unassigned_balance });

  const bars = (rows: { name: string; amount: number }[], total: number) => <div className="analytics-bars">
    {rows.map(row => <div key={row.name}><span><b>{row.name}</b><small>{fmt(row.amount)} · {pct(row.amount, total)} %</small></span><div><i style={{ width: pct(row.amount, total) + "%" }}/></div></div>)}
  </div>;

  const budgetTable = (lines: { name: string; planned: number; actual: number }[], kind: "income" | "expense") => <div className="analytics-bars">
    {lines.map(line => <div key={line.name}><span><b>{line.name}</b><small>{fmt(line.actual)} sur {fmt(line.planned)} {kind === "income" ? "prévus" : "budgétés"} · {pct(line.actual, line.planned)} %</small></span><div><i style={{ width: pct(line.actual, line.planned) + "%" }}/></div></div>)}
  </div>;

  return (
    <section className="page manage-page bilan-page">
      <header className="page-header">
        <div><PageIcon href="/bilan" icon="chart"/><h1>Bilan financier</h1><p>Les comptes de l’association, ouverts à tous les membres. Seuls des totaux sont affichés : personne ne voit ce qu’un autre membre a payé.</p></div>
        {manager && <div className="header-actions"><Link className="button secondary" href="/finance"><UiIcon name="wallet"/>Gérer les finances</Link></div>}
      </header>

      <div className="mg-stats stat-grid manage-stats">
        <article><span className="icon-tile" style={{ "--tile": "var(--accent)" } as React.CSSProperties}><UiIcon name="wallet"/></span><small>En caisse aujourd’hui</small><strong>{fmt(totals.balance)}</strong><span>tous comptes confondus</span></article>
        <article><span className="icon-tile" style={{ "--tile": "var(--ok)" } as React.CSSProperties}><UiIcon name="arrowUp"/></span><small>Total des recettes</small><strong>{fmt(totals.income)}</strong><span>dont {fmt(totals.dues)} de cotisations</span></article>
        <article><span className="icon-tile" style={{ "--tile": "var(--coral)" } as React.CSSProperties}><UiIcon name="arrow"/></span><small>Total des dépenses</small><strong>{fmt(totals.expense)}</strong><span>{expenses.length ? expenses.length + " poste" + (expenses.length > 1 ? "s" : "") : "aucune dépense enregistrée"}</span></article>
        <article><span className="icon-tile" style={{ "--tile": "var(--violet)" } as React.CSSProperties}><UiIcon name="chart"/></span><small>Budget de l’exercice</small><strong>{budget?.label || "Non voté"}</strong><span>{budget ? day(budget.starts_on) + " → " + day(budget.ends_on) : "en attente du bureau"}</span></article>
      </div>

      <div className="analytics-grid">
        <article className="panel analytics-panel">
          <div><span className="eyebrow">D’où vient l’argent</span><h2>Recettes</h2></div>
          <div className="analytics-bars">
            {[["Cotisations des membres", totals.dues], ["Partenaires et soutiens", totals.partners], ["Prestations facturées", totals.invoices]].map(([label, value]) => <div key={label as string}><span><b>{label}</b><small>{fmt(value as number)}</small></span><div><i style={{ width: pct(value as number, totals.income) + "%" }}/></div></div>)}
          </div>
          {incomes.length > 0 && <><p className="eyebrow">Par catégorie</p>{bars(incomes, totals.income)}</>}
        </article>

        <article className="panel analytics-panel">
          <div><span className="eyebrow">Où va l’argent</span><h2>Dépenses</h2></div>
          {expenses.length ? bars(expenses, totals.expense) : <p className="muted">Aucune dépense n’est encore enregistrée. Le bureau les saisit au fur et à mesure, avec leur justificatif.</p>}
        </article>

        <article className="panel analytics-panel">
          <div><span className="eyebrow">Trésorerie</span><h2>Où est l’argent</h2></div>
          <div className="dues-history-list">
            {accounts.map(account => <div key={account.name}><span><b>{account.name}</b><small>{accountKinds[account.kind] || "—"}</small></span><strong>{fmt(account.balance)}</strong></div>)}
            {!accounts.length && <p className="muted">Aucun compte de trésorerie n’est ouvert.</p>}
          </div>
        </article>

        <article className="panel analytics-panel">
          <div><span className="eyebrow">12 derniers mois</span><h2>Entrées et sorties</h2></div>
          {summary.months.length ? <div className="analytics-bars">
            {summary.months.map(m => <div key={m.month}><span><b>{monthLabel(m.month)}</b><small>+ {fmt(m.income)} · − {fmt(m.expense)}</small></span><div className="bilan-month"><i style={{ width: pct(Number(m.income), monthMax) + "%" }}/><i className="out" style={{ width: pct(Number(m.expense), monthMax) + "%" }}/></div></div>)}
          </div> : <p className="muted">Aucun mouvement sur les douze derniers mois.</p>}
        </article>
      </div>

      <article className="panel analytics-panel" id="budget">
        <div><span className="eyebrow">Budget</span><h2>{budget ? "Budget " + budget.label + " : prévu et réalisé" : "Budget de l’exercice"}</h2></div>
        {budget ? <>
          {budgetIncome.length > 0 && <><p className="eyebrow">Recettes prévues</p>{budgetTable(budgetIncome, "income")}</>}
          {budgetExpense.length > 0 && <><p className="eyebrow">Dépenses prévues</p>{budgetTable(budgetExpense, "expense")}</>}
          {!budget.lines.length && <p className="muted">Ce budget ne contient encore aucune ligne.</p>}
        </> : <p className="muted">Aucun budget n’a encore été approuvé. Dès que le bureau l’aura voté, chaque poste apparaîtra ici avec ce qui a déjà été dépensé ou encaissé.</p>}
      </article>

      {summary.dues_cycles.length > 0 && <article className="panel analytics-panel">
        <div><span className="eyebrow">Cotisations</span><h2>Appels de cotisation</h2></div>
        <div className="dues-history-list">
          {summary.dues_cycles.map(cycle => <div key={cycle.label + cycle.due_on}><span><b>{cycle.label}</b><small>{cycleStatus[cycle.status] || cycle.status} · échéance {day(cycle.due_on)}</small></span><strong>{fmt(cycle.collected)} encaissés</strong></div>)}
        </div>
      </article>}

      <article className="panel analytics-panel" id="mon-compte">
        <div><span className="eyebrow">Visible par vous seul</span><h2>Mon compte</h2></div>
        {member ? <>
          <div className="mg-stats stat-grid">
            <article><small>J’ai versé au total</small><strong>{fmt(myTotal)}</strong><span>{myPayments?.length || 0} paiement{(myPayments?.length || 0) > 1 ? "s" : ""} confirmé{(myPayments?.length || 0) > 1 ? "s" : ""}</span></article>
            <article className={myBalance > 0 ? "attention-stat" : ""}><small>Reste à régler</small><strong>{fmt(myBalance)}</strong><span>{myBalance > 0 ? "sur mes cotisations" : "je suis à jour"}</span></article>
          </div>
          <div className="dues-history-list">
            {(myDues || []).map((row: any) => <div key={row.cycle_label + row.due_on}><span><b>{row.cycle_label}</b><small>Échéance {day(row.due_on)}</small></span><span><strong>{fmt(row.paid_amount)} / {fmt(Math.max(0, Number(row.amount_due) - Number(row.waived_amount)))}</strong><em className={"badge dues-" + row.current_status}>{dueStatus[row.current_status] || row.current_status}</em></span></div>)}
          </div>
          <div className="header-actions">{myBalance > 0 && <Link className="button primary" href="/pay"><UiIcon name="wallet"/>Payer ma cotisation</Link>}<Link className="button secondary" href="/me#recus"><UiIcon name="document"/>Mes reçus</Link></div>
        </> : <p className="muted">Votre compte n’est pas encore rattaché à une fiche membre active.</p>}
      </article>

      <p className="muted">Calculé sur toutes les écritures enregistrées dans l’application{totals.last_entry ? ", dernière écriture le " + day(totals.last_entry) : ""}.</p>
    </section>
  );
}
