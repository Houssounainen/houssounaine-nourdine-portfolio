import { notFound } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { getPublicSettings } from "@/lib/public-settings";
import { OfficialDocument } from "@/components/official-document";
import { formatAriary, formatDate, getSignatories } from "@/lib/official-documents";
import { ariaryInWords } from "@/lib/amount-words";

export const metadata = { title: "Devis" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; tone: "ok" | "warn" | "muted" }> = {
  accepted: { label: "Accepté", tone: "ok" },
  cancelled: { label: "Annulé", tone: "muted" },
  draft: { label: "Brouillon", tone: "warn" },
};

export default async function QuotePrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await getAccessContext("documents_manage");
  if (!context.allowed) notFound();
  const { supabase } = context;

  const [{ data: quote }, { data: items }, settings, signatories] = await Promise.all([
    supabase.from("quotes").select("id,number,recipient_name,recipient_email,recipient_phone,recipient_address,subject,total,status,issued_at,valid_until,notes").eq("id", id).maybeSingle(),
    supabase.from("quote_items").select("id,position,description,quantity,unit_price").eq("quote_id", id).order("position"),
    getPublicSettings(),
    getSignatories(supabase, [{ slug: "president", title: "Le Président" }]),
  ]);
  if (!quote) notFound();
  const total = Number(quote.total || 0);

  return <OfficialDocument
    settings={settings}
    kind="Devis"
    number={quote.number}
    backHref={"/documents/quotes/" + quote.id}
    backLabel="Retour au devis"
    status={STATUS[quote.status]}
    signatories={[...signatories, { title: "Bon pour accord (client)", name: quote.recipient_name }]}
    meta={[
      { label: "Date", value: formatDate(quote.issued_at) },
      ...(quote.valid_until ? [{ label: "Valable jusqu’au", value: formatDate(quote.valid_until) }] : []),
    ]}
  >
    <div className="official-parties">
      <div><small>Émetteur</small><b>{settings.association_short_name}</b><span>{settings.association_name}</span></div>
      <div><small>Destinataire</small><b>{quote.recipient_name}</b>{quote.recipient_address && <span>{quote.recipient_address}</span>}<span>{[quote.recipient_email, quote.recipient_phone].filter(Boolean).join(" · ")}</span></div>
    </div>
    <p className="official-subject"><small>Objet</small>{quote.subject}</p>

    <table className="official-table">
      <thead><tr><th>N°</th><th>Désignation</th><th className="num">Qté</th><th className="num">Prix unitaire</th><th className="num">Montant</th></tr></thead>
      <tbody>
        {(items || []).map((item, index) => <tr key={item.id}>
          <td>{index + 1}</td><td>{item.description}</td><td className="num">{Number(item.quantity).toLocaleString("fr-FR")}</td>
          <td className="num">{formatAriary(Number(item.unit_price))}</td><td className="num">{formatAriary(Number(item.quantity) * Number(item.unit_price))}</td>
        </tr>)}
        {!items?.length && <tr><td colSpan={5} className="official-empty">Aucune ligne sur ce devis.</td></tr>}
      </tbody>
    </table>

    <div className="official-totals">
      <div className="official-grand"><span>Total du devis</span><strong>{formatAriary(total)}</strong></div>
    </div>
    <p className="official-words">Arrêté le présent devis à la somme de : <b>{ariaryInWords(total)}</b>.</p>
    {quote.notes && <p className="official-notes"><small>Note</small>{quote.notes}</p>}
  </OfficialDocument>;
}
