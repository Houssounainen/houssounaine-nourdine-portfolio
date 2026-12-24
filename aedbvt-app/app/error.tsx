"use client";

import { useEffect, useState } from "react";
import { UiIcon } from "@/components/ui-icon";

/** Erreur sur une page publique (accueil, actualités, adhésion…). */
export default function PublicError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    console.error("AEDBVT public page error", error);
    setOffline(typeof navigator !== "undefined" && navigator.onLine === false);
  }, [error]);

  return <main className="access-state-page st-page">
    <article className="access-state-card st-card">
      <div className="st-illus tone-warn" aria-hidden="true">
        <span className="st-illus-big"><UiIcon name="bolt"/></span>
      </div>
      <span className="eyebrow">AEDBVT</span>
      <h1>{offline ? "Pas de connexion" : "La page n’a pas pu s’afficher"}</h1>
      <p>{offline ? "Votre téléphone semble hors connexion. Réessayez dès que le réseau revient." : "Un incident passager a empêché l’affichage. Réessayez dans un instant."}</p>
      {error.digest && <code>{error.digest}</code>}
      <div className="access-state-actions">
        <button className="button primary" type="button" onClick={reset}>Réessayer</button>
        <a className="button secondary" href="/">Accueil</a>
      </div>
    </article>
  </main>;
}
