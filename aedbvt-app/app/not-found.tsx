import Link from "next/link";

export default function NotFound(){
  return <main className="access-state-page st-page">
    <article className="access-state-card st-card">
      <div className="st-illus" aria-hidden="true">
        <span className="st-illus-big">404</span>
      </div>
      <span className="eyebrow">AEDBVT</span>
      <h1>Page introuvable</h1>
      <p>Le lien demandé n’existe pas ou la ressource n’est plus disponible.</p>
      <div className="access-state-actions">
        <Link className="button primary" href="/">Retour à l’accueil</Link>
        <Link className="button secondary" href="/dashboard">Espace membre</Link>
      </div>
    </article>
  </main>;
}
