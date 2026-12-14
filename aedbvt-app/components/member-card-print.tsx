import Link from "next/link";
import { PrintButton } from "@/components/print-button";
import { MemberIdCard } from "@/components/member-id-card";
import type { MemberCardData } from "@/lib/member-card";
import type { PublicSettings } from "@/lib/public-settings";

/** Page d’impression de la carte : recto et verso à taille réelle (85,6 × 54 mm), avec traits de coupe. */
export function MemberCardPrint({ data, settings, presidentName, signatureUrl, stampUrl, backHref, backLabel }: { data: MemberCardData; settings: PublicSettings; presidentName: string | null; signatureUrl?: string | null; stampUrl?: string | null; backHref: string; backLabel: string }) {
  const contact = [settings.contact_phone, settings.contact_email, settings.association_city].filter(Boolean).join(" · ");
  return <section className="page card-print-page">
    <div className="official-toolbar no-print">
      <Link className="back-link" href={backHref}>← {backLabel}</Link>
      <PrintButton label="Imprimer / enregistrer en PDF"/>
    </div>
    <div className="card-print-sheet">
      <MemberIdCard data={data} associationName={settings.association_name} shortName={settings.association_short_name} contact={contact} presidentName={presidentName} signatureUrl={signatureUrl} stampUrl={stampUrl}/>
      <p className="card-print-note">À l’impression, la carte sort à taille réelle (format carte bancaire). Découpe le long des pointillés, puis colle ou imprime recto-verso. Pense à cocher « Graphiques d’arrière-plan » dans la fenêtre d’impression.</p>
    </div>
  </section>;
}
