import Link from "next/link";
import { ShareButton } from "@/components/share-button";

export function MemberCardActions({ verificationUrl }: { verificationUrl: string }) {
  return (
    <div className="member-card-actions no-print">
      <Link className="button secondary" href="/me/card">Imprimer la carte (recto-verso)</Link>
      <a className="button primary" href={verificationUrl} target="_blank" rel="noreferrer">Vérifier la carte</a>
      <ShareButton title="Ma carte de membre AEDBVT" text="Ma carte de membre AEDBVT : vérifiable en ligne" url={verificationUrl} label="Partager le lien de vérification"/>
    </div>
  );
}
