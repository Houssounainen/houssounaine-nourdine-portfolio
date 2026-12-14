import Image from "next/image";
import type { ReactNode } from "react";
import type { MemberCardData } from "@/lib/member-card";

const STATUS: Record<string, string> = { active: "Actif", pending: "En attente", inactive: "Inactif" };

function academicYear(date = new Date()) {
  const year = Number(date.toLocaleDateString("en-CA", { year: "numeric", timeZone: "Indian/Antananarivo" }));
  const month = Number(date.toLocaleDateString("en-CA", { month: "numeric", timeZone: "Indian/Antananarivo" }));
  return month >= 9 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

function shortDate(value: string | null) {
  if (!value) return "—";
  return new Date(value.length === 10 ? value + "T12:00:00" : value).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Indian/Antananarivo" });
}

/**
 * Carte de membre au format CR80 (85,6 × 54 mm), recto et verso.
 * Recto : en-tête (logo + association), photo, identité alignée sur une grille, bandeau année universitaire et validité.
 * Verso : QR de vérification, signature du Président, coordonnées.
 */
export function MemberIdCard({ data, associationName, shortName, contact, presidentName, signatureUrl, stampUrl, photo, side = "both" }: {
  data: MemberCardData;
  associationName: string;
  shortName: string;
  contact: string;
  presidentName: string | null;
  /** Signature du Président et cachet (page Identité), liens signés. */
  signatureUrl?: string | null;
  stampUrl?: string | null;
  /** Permet d’insérer la photo modifiable dans « Mon espace ». */
  photo?: ReactNode;
  side?: "front" | "back" | "both";
}) {
  const { member } = data;
  const status = STATUS[member.status] || member.status;
  const studies = [member.program, member.study_level].filter(Boolean).join(" · ");

  const front = <div className="id-card id-card-front" aria-label="Carte de membre, recto">
    <div className="id-card-guilloche" aria-hidden="true"/>
    <header className="id-card-head">
      <Image src="/aedbvt-logo.webp" alt="" width={44} height={44}/>
      <div><b>{shortName}</b><span>{associationName}</span></div>
      <em>Carte de membre</em>
    </header>
    <div className="id-card-main">
      <div className="id-card-photo">
        {photo ?? (data.photoUrl ? <img src={data.photoUrl} alt={"Photo de " + member.full_name}/> : <span>{member.full_name.split(/\s+/).map(part => part[0]).slice(0, 2).join("").toUpperCase()}</span>)}
      </div>
      <dl className="id-card-fields">
        <div className="id-card-name"><dt>Nom et prénom</dt><dd>{member.full_name}</dd></div>
        <div><dt>N° de membre</dt><dd className="mono">{member.member_number || "—"}</dd></div>
        <div><dt>Qualité</dt><dd>{data.position || data.roleLabel}</dd></div>
        <div><dt>Village</dt><dd>{member.village || "—"}</dd></div>
        {studies && <div><dt>Études</dt><dd>{studies}</dd></div>}
      </dl>
    </div>
    <footer className="id-card-band">
      <span>Année universitaire <b>{academicYear()}</b></span>
      <span>Valable jusqu’au <b>{shortDate(data.validUntil)}</b></span>
      <i className={"id-card-status" + (member.status === "active" ? " is-active" : "")}>{status}</i>
    </footer>
  </div>;

  const back = <div className="id-card id-card-back" aria-label="Carte de membre, verso">
    <div className="id-card-guilloche" aria-hidden="true"/>
    <div className="id-card-back-main">
      <div className="id-card-qr"><img src={data.qr} alt="QR code de vérification de la carte"/><small>Scanner pour vérifier</small></div>
      <div className="id-card-back-text">
        <b>{shortName}</b>
        <p>Cette carte est personnelle. Elle atteste l’adhésion de son titulaire à l’association et se vérifie en ligne grâce au QR code.</p>
        <dl>
          <div><dt>Membre depuis</dt><dd>{shortDate(member.joined_at)}</dd></div>
          <div><dt>Cotisation</dt><dd>{data.duesUpToDate ? "À jour" : "À régulariser"}</dd></div>
        </dl>
        <div className="id-card-signature">
          {(signatureUrl || stampUrl) && <div className="id-card-sign-art">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {stampUrl && <img className="id-card-stamp" src={stampUrl} alt="Cachet de l’association"/>}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {signatureUrl && <img className="id-card-sign-img" src={signatureUrl} alt="Signature du Président"/>}
          </div>}
          <span className="id-card-sign-line"/><small>Le Président{presidentName ? " · " + presidentName : ""}</small></div>
      </div>
    </div>
    <footer className="id-card-back-foot">{contact || associationName} · En cas de perte, merci de la remettre à l’association.</footer>
  </div>;

  if (side === "front") return front;
  if (side === "back") return back;
  return <div className="id-card-pair">{front}{back}</div>;
}
