import Link from "next/link";

export function MemberCardActions({ verificationUrl }: { verificationUrl: string }) {
  return (
    <div className="member-card-actions no-print">
      <Link className="button secondary" href="/me/card">Imprimer la carte (recto-verso)</Link>
      <a className="button primary" href={verificationUrl} target="_blank" rel="noreferrer">Vérifier la carte</a>
    </div>
  );
}
