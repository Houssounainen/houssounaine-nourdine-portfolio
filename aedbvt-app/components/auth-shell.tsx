import Image from "next/image";
import Link from "next/link";

/** Écran d’authentification : bandeau de l’association à gauche, formulaire à droite. */
export function AuthShell({ eyebrow, title, intro, children, foot }: {
  eyebrow?: string; title: string; intro?: React.ReactNode; children: React.ReactNode; foot?: React.ReactNode;
}) {
  return <main id="contenu" className="auth-x">
    <aside className="auth-x-visual">
      <Link href="/" className="auth-x-id" aria-label="Retour à l’accueil">
        <Image src="/aedbvt-logo.webp" alt="" width={132} height={132} priority/>
        <span>Association des Étudiants de Darsalama et Bandrani‑Vouani à Tuléar</span>
      </Link>
      <p>Tuléar, Madagascar</p>
    </aside>
    <div className="auth-x-main">
      <section className="auth-x-card">
        {eyebrow && <p className="auth-x-eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {intro && <div className="auth-x-intro">{intro}</div>}
        {children}
        {foot}
      </section>
      <nav className="auth-x-links" aria-label="Liens institutionnels">
        <Link href="/">Accueil</Link><Link href="/support">Support</Link><Link href="/privacy">Confidentialité</Link><Link href="/terms">Conditions</Link>
      </nav>
    </div>
  </main>;
}
