import { notFound } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { getPublicSettings } from "@/lib/public-settings";
import { OfficialDocument } from "@/components/official-document";
import { FINANCE_SIGNATORIES, formatAriary, formatDate, getSignatories } from "@/lib/official-documents";
import { ariaryInWords } from "@/lib/amount-words";

export const metadata = { title: "Reçu de règlement" };
export const dynamic = "force-dynamic";

type InvoiceRef = { id: string; number: string; recipient_name: string; subject: string };

/** Reçu officiel A4 d’un règlement de facture, avec logo, signature et cachet. */
export default async function InvoicePaymentReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await getAccessContext("finance_manage");
  if (!context.allowed) notFound();
  const { supabase } = context;

  const [{ data: payment }, settings, finance] = await Promise.all([
    supabase.from("invoice_payments")
      .select("id,amount,method,external_reference,receipt_number,paid_at,notes,invoices(id,number,recipient_name,subject)")
      .eq("id", id).maybeSingle(),
    getPublicSettings(),
    getSignatories(supabase, FINANCE_SIGNATORIES),
  ]);
  if (!payment) notFound();
  // Le reçu est signé par le Trésorier ; tant que le poste est vacant, le Président signe à sa place.
  const signatories = [finance.find(person => person.slug === "tresorerie" && person.name) || finance.find(person => person.slug === "president") || finance[0]];

  const invoice = (Array.isArray(payment.invoices) ? payment.invoices[0] : payment.invoices) as InvoiceRef | null;
  const amount = Number(payment.amount || 0);
  const number = payment.receipt_number || payment.id.slice(0, 8).toUpperCase();

  return <OfficialDocument
    settings={settings}
    kind="Reçu"
    number={number}
    backHref={invoice ? "/documents/invoices/" + invoice.id : "/documents"}
    backLabel={invoice ? "Retour à la facture" : "Documents"}
    status={{ label: "Payé", tone: "ok" }}
    signatories={signatories}
    meta={[{ label: "Date du règlement", value: formatDate(payment.paid_at) }]}
  >
    <div className="official-receipt">
      <p>Reçu de <b>{invoice?.recipient_name || "—"}</b></p>
      <p>la somme de <b>{formatAriary(amount)}</b></p>
      <p className="official-words">soit : <b>{ariaryInWords(amount)}</b></p>
      <p>en règlement de la facture <b>{invoice?.number || "—"}</b>{invoice?.subject ? <> : {invoice.subject}</> : null}</p>
    </div>
    <dl className="official-facts">
      <div><dt>Moyen de paiement</dt><dd>{payment.method || "—"}</dd></div>
      <div><dt>Référence de l’opération</dt><dd>{payment.external_reference || "—"}</dd></div>
      <div><dt>N° de reçu</dt><dd>{number}</dd></div>
    </dl>
    {payment.notes && <p className="official-notes"><small>Note</small>{payment.notes}</p>}
  </OfficialDocument>;
}
