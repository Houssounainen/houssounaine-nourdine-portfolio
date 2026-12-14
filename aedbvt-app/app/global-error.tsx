"use client";

/** Dernier filet : même la mise en page générale n’a pas pu se charger. Styles intégrés, sans dépendance. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <html lang="fr">
    <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#071a3d", color: "#0b1b33", fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif" }}>
      <main style={{ maxWidth: 440, padding: 28, borderRadius: 20, background: "#fff", textAlign: "center" }}>
        <p style={{ margin: 0, fontSize: 12, fontWeight: 800, letterSpacing: ".14em", color: "#2a5bd7" }}>AEDBVT</p>
        <h1 style={{ margin: "10px 0 8px", fontSize: 24 }}>L’application n’a pas pu démarrer</h1>
        <p style={{ margin: "0 0 20px", color: "#526178", lineHeight: 1.6 }}>Vérifiez votre connexion, puis réessayez. Vos données ne sont pas perdues.</p>
        <button type="button" onClick={reset} style={{ minHeight: 44, padding: "10px 18px", border: 0, borderRadius: 12, background: "#2a5bd7", color: "#fff", fontWeight: 800, cursor: "pointer" }}>Réessayer</button>
      </main>
    </body>
  </html>;
}
