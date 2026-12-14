import { notFound } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { getPublicSettings } from "@/lib/public-settings";
import { OfficialDocument } from "@/components/official-document";
import { FINANCE_SIGNATORIES, formatAriary, formatDate, getSignatories } from "@/lib/official-documents";
import { ariaryInWords } from "@/lib/amount-words";

export const metadata = { title: "Facture" };
export const dynamic = "force-dynamic";

export default async function InvoicePrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await getAccessContext("finance_manage");
  if (!context.allowed) notFound();
  const { supabase } = context;

  const [{ data: invoice }, { data: items }, { data: payments }, settings, finance] = await Promise.all([
    supabase.from("invoices").select("id,number,recipient_name,recipient_email,recipient_phone,recipient_address,subject,total,status,issued_at,due_at,notes").eq("id", id).maybeSingle(),
    supabase.from("invoice_items").select("id,position,description,quantity,unit_price").eq("invoice_id", id).order("position"),
    supabase.from("invoice_payments").select("amount").eq("invoice_id", id),
    getPublicSettings(),
    getSignatories(supabase, FINANCE_SIGNATORIES),
  ]);
  if (!invoice) notFound();
  // Seuls les postes pourvus signent (le Président signe seul tant que le Trésorier n’est pas élu).
  const named = finance.filter(person => person.name);
  const signatories = named.length ? named : finance;

  const total = Number(invoice.total || 0);
  const paid = (payments || []).reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const remaining = Math.max(0, total - paid);
  const status = invoice.status === "cancelled" ? { label: "Annulée", tone: "muted" as const }
    : invoice.status === "paid" || (total > 0 && remaining === 0) ? { label: "Payée", tone: "ok" as const }
    : paid > 0 ? { label: "Partiellement payée", tone: "warn" as const } : undefined;

  return <OfficialDocument
    settings={settings}
    kind="Facture"
    number={invoice.number}
    backHref={"/documents/invoices/" + invoice.id}
    backLabel="Retour à la facture"
    status={status}
    signatories={signatories}
    meta={[
      { label: "Date d’émission", value: formatDate(invoice.issued_at) },
      ...(invoice.due_at ? [{ label: "Échéance", value: formatDate(invoice.due_at) }] : []),
    ]}
  >
    <div className="official-parties">
      <div><small>Émetteur</small><b>{settings.association_short_name}</b><span>{settings.association_name}</span></div>
      <div><small>Facturé à</small><b>{invoice.recipient_name}</b>{invoice.recipient_address && <span>{invoice.recipient_address}</span>}<span>{[invoice.recipient_email, invoice.recipient_phone].filter(Boolean).join(" · ")}</span></div>
    </div>
    <p className="official-subject"><small>Objet</small>{invoice.subject}</p>

    <table className="official-table">
      <thead><tr><th>N°</th><th>Désignation</th><th className="num">Qté</th><th className="num">Prix unitaire</th><th className="num">Montant</th></tr></thead>
      <tbody>
        {(items || []).map((item, index) => <tr key={item.id}>
          <td>{index + 1}</td><td>{item.description}</td><td className="num">{Number(item.quantity).toLocaleString("fr-FR")}</td>
          <td className="num">{formatAriary(Number(item.unit_price))}</td><td className="num">{formatAriary(Number(item.quantity) * Number(item.unit_price))}</td>
        </tr>)}
        {!items?.length && <tr><td colSpan={5} className="official-empty">Aucune ligne sur cette facture.</td></tr>}
      </tbody>
    </table>

    <div className="official-totals">
      <div><span>Total</span><strong>{formatAriary(total)}</strong></div>
      {paid > 0 && <div><span>Déjà réglé</span><strong>{formatAriary(paid)}</strong></div>}
      <div className="official-grand"><span>Net à payer</span><strong>{formatAriary(remaining)}</strong></div>
    </div>
    <p className="official-words">Arrêtée la présente facture à la somme de : <b>{ariaryInWords(total)}</b>.</p>
    {invoice.notes && <p className="official-notes"><small>Note</small>{invoice.notes}</p>}
  </OfficialDocument>;
}
