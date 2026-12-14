import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { getSignatories } from "@/lib/official-documents";
import { SIGNATURE_POSTS, getBrandAssets } from "@/lib/brand-assets";
import { PageIcon } from "@/components/manage/page-icon";
import { BrandAssetUploader } from "@/components/brand-asset-uploader";
import { ConfirmButton } from "@/components/confirm-button";
import { removeBrandAsset } from "./actions";

export const dynamic = "force-dynamic";

export default async function IdentityPage() {
  const { allowed, supabase } = await getAccessContext("admin_manage");
  if (!allowed) notFound();
  const [brand, holders] = await Promise.all([
    getBrandAssets(supabase),
    getSignatories(supabase, SIGNATURE_POSTS.map(post => ({ slug: post.slug, title: post.title }))),
  ]);
  const president = holders.find(person => person.slug === "president");
  const previewSignature = brand.signatureUrls.president;

  return <section className="page identity-page">
    <header className="page-header"><div><PageIcon href="/admin"/><h1>Identité de l’association</h1></div><Link className="button secondary" href="/admin/settings">← Paramètres</Link></header>
    <p className="muted identity-intro">Enregistrés une seule fois ici, le logo, les signatures et le cachet sont repris sur les reçus, factures, devis, cartes de membre et le rapport d’AG. Les fichiers restent privés : seuls les comptes connectés les voient, et uniquement sur ces documents.</p>

    <div className="identity-grid">
      <article className="panel identity-card">
        <div><span className="eyebrow">Logo</span><h2>Sceau officiel</h2></div>
        <div className="identity-preview"><Image src="/aedbvt-logo.webp" alt="Logo AEDBVT" width={150} height={150}/></div>
        <p className="muted">En place sur l’application, les icônes et l’en-tête des documents.</p>
      </article>

      <article className="panel identity-card">
        <div><span className="eyebrow">Cachet</span><h2>Cachet de l’association</h2></div>
        <div className="identity-preview">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {brand.stampUrl ? <img src={brand.stampUrl} alt="Cachet actuel" className="identity-stamp"/> : <div className="official-stamp"><span>Aucun cachet</span></div>}
        </div>
        <p className="muted">Image ronde sur fond transparent de préférence (PNG). Elle est apposée légèrement inclinée, comme un vrai tampon.</p>
        <div className="identity-actions">
          <BrandAssetUploader slot="stamp" label="le cachet" hasFile={!!brand.stampUrl}/>
          {brand.stampUrl && <form action={removeBrandAsset}><input type="hidden" name="slot" value="stamp"/><ConfirmButton message="Retirer le cachet des documents ?" className="button secondary">Retirer</ConfirmButton></form>}
        </div>
      </article>
    </div>

    <h2 className="identity-section">Signatures du Bureau</h2>
    <div className="identity-grid">
      {holders.map(person => {
        const url = person.slug ? brand.signatureUrls[person.slug] : undefined;
        return <article className="panel identity-card" key={person.slug}>
          <div><span className="eyebrow">{person.title}</span><h2>{person.name || "Poste vacant"}</h2></div>
          <div className="identity-preview identity-signature">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {url ? <img src={url} alt={"Signature · " + person.title}/> : <span className="muted">Aucune signature</span>}
          </div>
          <div className="identity-actions">
            <BrandAssetUploader slot={person.slug!} label="la signature" hasFile={!!url}/>
            {url && <form action={removeBrandAsset}><input type="hidden" name="slot" value={person.slug}/><ConfirmButton message="Retirer cette signature des documents ?" className="button secondary">Retirer</ConfirmButton></form>}
          </div>
        </article>;
      })}
    </div>
    <p className="muted identity-note">Signez au stylo noir ou bleu sur une feuille blanche, puis photographiez ou scannez. Le fond blanc est retiré automatiquement. Le reçu porte la signature du Trésorier ; tant que ce poste est vacant, c’est le Président qui signe.</p>

    <h2 className="identity-section">Aperçu sur un document</h2>
    <div className="identity-sample official-sheet">
      <footer className="official-sign">
        <div className="official-signature">
          <small>Le Président</small>
          <b>{president?.name || " "}</b>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {previewSignature && <img className="official-signature-img" src={previewSignature} alt="Signature du Président"/>}
          <span className="official-signature-line">Signature</span>
        </div>
        {brand.stampUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img className="official-stamp-img" src={brand.stampUrl} alt="Cachet de l’association"/>
          : <div className="official-stamp"><span>Cachet de l’association</span></div>}
      </footer>
    </div>
  </section>;
}

export const metadata = { title: "Identité visuelle" };
