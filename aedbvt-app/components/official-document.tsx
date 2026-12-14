import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import type { PublicSettings } from "@/lib/public-settings";
import type { Signatory } from "@/lib/official-documents";
import { PrintButton } from "@/components/print-button";
import { createClient } from "@/lib/supabase/server";
import { getBrandAssets } from "@/lib/brand-assets";

/**
 * Mise en page commune des documents officiels (facture, devis, reçu) :
 * en-tête avec logo, références, corps, signatures, cachet et pied de page. Format A4 à l’impression.
 * Signatures et cachet viennent de la page Identité (fichiers privés, liens signés).
 */
export async function OfficialDocument({
  settings,
  kind,
  number,
  meta,
  backHref,
  backLabel,
  status,
  signatories,
  children,
}: {
  settings: PublicSettings;
  kind: string;
  number: string;
  meta: { label: string; value: string }[];
  backHref: string;
  backLabel: string;
  status?: { label: string; tone: "ok" | "warn" | "muted" };
  signatories: Signatory[];
  children: ReactNode;
}) {
  const contacts = [settings.official_address, settings.contact_phone, settings.contact_email].filter(Boolean);
  const brand = await getBrandAssets(await createClient());
  const printedOn = new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Indian/Antananarivo" });

  return <section className="page official-page">
    <div className="official-toolbar no-print">
      <Link className="back-link" href={backHref}>← {backLabel}</Link>
      <PrintButton label="Imprimer / enregistrer en PDF"/>
    </div>

    <article className="official-sheet">
      <header className="official-head">
        <div className="official-brand">
          <Image src="/aedbvt-logo.webp" alt={settings.association_short_name} width={68} height={68} priority/>
          <div>
            <strong>{settings.association_short_name}</strong>
            <span>{settings.association_name}</span>
            <small>{[settings.association_city, settings.association_country].filter(Boolean).join(" · ")}</small>
            {contacts.length > 0 && <small>{contacts.join(" · ")}</small>}
          </div>
        </div>
        <div className="official-ref">
          <h1>{kind}</h1>
          <b>N° {number}</b>
          {meta.map(item => <small key={item.label}>{item.label} : <span>{item.value}</span></small>)}
          {status && <span className={`official-status official-status-${status.tone}`}>{status.label}</span>}
        </div>
      </header>

      <div className="official-body">{children}</div>

      <footer className="official-sign">
        {signatories.map(person => {
          const signature = person.slug ? brand.signatureUrls[person.slug] : null;
          return <div className="official-signature" key={person.title}>
            <small>{person.title}</small>
            <b>{person.name || " "}</b>
            {signature && <img className="official-signature-img" src={signature} alt={"Signature, " + person.title}/>}
            <span className="official-signature-line">Signature</span>
          </div>;
        })}
        {brand.stampUrl
          ? <div className="official-stamp has-stamp"><img className="official-stamp-img" src={brand.stampUrl} alt="Cachet de l’association"/></div>
          : <div className="official-stamp" aria-label="Emplacement du cachet"><span>Cachet de l’association</span></div>}
      </footer>

      <p className="official-foot">
        {settings.association_short_name} · Document officiel n° {number} · édité le {printedOn} · Toute rature ou surcharge rend ce document nul.
      </p>
    </article>
  </section>;
}
