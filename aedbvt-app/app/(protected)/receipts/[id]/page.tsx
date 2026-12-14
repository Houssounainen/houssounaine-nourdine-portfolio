import { notFound } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { getPublicSettings } from "@/lib/public-settings";
import { can } from "@/lib/access";
import { OfficialDocument } from "@/components/official-document";
import { FINANCE_SIGNATORIES, formatAriary, formatDate, getSignatories } from "@/lib/official-documents";
import { ariaryInWords } from "@/lib/amount-words";

export const metadata = { title: "Reçu" };
export const dynamic = "force-dynamic";

type Payment = {
  id: string; amount: number; method: string | null; external_reference: string | null; receipt_number: string | null;
  paid_at: string | null; status: string; notes: string | null;
  members: { id: string; full_name: string; member_number: string | null; village: string | null } | { id: string; full_name: string; member_number: string | null; village: string | null }[] | null;
  membership_dues_cycles: { label: string } | { label: string }[] | null;
};

/** Reçu de paiement imprimable. Visible par le Bureau et par le membre concerné (règles d’accès de la base). */
export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await getAccessContext();
  if (!context.user) notFound();
  const { supabase } = context;

  const [{ data }, settings, finance] = await Promise.all([
    supabase.from("payments")
      .select("id,amount,method,external_reference,receipt_number,paid_at,status,notes,members(id,full_name,member_number,village),membership_dues_cycles(label)")
      .eq("id", id).in("status", ["confirmed", "cancelled"]).maybeSingle(),
    getPublicSettings(),
    getSignatories(supabase, FINANCE_SIGNATORIES),
  ]);
  const payment = data as Payment | null;
  if (!payment) notFound();
  // Le reçu est signé par le Trésorier ; tant que le poste est vacant, le Président signe à sa place.
  const signatories = [finance.find(person => person.slug === "tresorerie" && person.name) || finance.find(person => person.slug === "president") || finance[0]];

  const member = Array.isArray(payment.members) ? payment.members[0] : payment.members;
  const cycle = Array.isArray(payment.membership_dues_cycles) ? payment.membership_dues_cycles[0] : payment.membership_dues_cycles;
  const staff = can(context.role, "finance_manage");
  const amount = Number(payment.amount || 0);
  const number = payment.receipt_number || payment.id.slice(0, 8).toUpperCase();

  return <OfficialDocument
    settings={settings}
    kind="Reçu"
    number={number}
    backHref={staff && member ? "/members/" + member.id : staff ? "/finance" : "/me"}
    backLabel={staff && member ? "Fiche du membre" : staff ? "Finances" : "Mon espace"}
    status={payment.status === "cancelled" ? { label: "Annulé", tone: "muted" } : { label: "Payé", tone: "ok" }}
    signatories={signatories}
    meta={[{ label: "Date du paiement", value: formatDate(payment.paid_at) }]}
  >
    <div className="official-receipt">
      <p>Reçu de <b>{member?.full_name || "—"}</b>{member?.member_number && <> (membre n° {member.member_number}{member.village ? ", " + member.village : ""})</>}</p>
      <p>la somme de <b>{formatAriary(amount)}</b></p>
      <p className="official-words">soit : <b>{ariaryInWords(amount)}</b></p>
      <p>au titre de : <b>{cycle?.label ? "cotisation « " + cycle.label + " »" : payment.notes || "cotisation / paiement associatif"}</b></p>
    </div>
    <dl className="official-facts">
      <div><dt>Moyen de paiement</dt><dd>{payment.method || "—"}</dd></div>
      <div><dt>Référence de l’opération</dt><dd>{payment.external_reference || "—"}</dd></div>
      <div><dt>N° de reçu</dt><dd>{number}</dd></div>
    </dl>
  </OfficialDocument>;
}
