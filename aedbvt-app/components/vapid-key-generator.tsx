"use client";

import { useState } from "react";

type Keys = { publicKey: string; privateKey: string };

function base64url(bytes: Uint8Array) {
  let text = "";
  bytes.forEach(byte => { text += String.fromCharCode(byte); });
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Crée une paire de clés Web Push (VAPID, P-256) dans le navigateur : rien n’est envoyé au serveur. */
async function createKeys(): Promise<Keys> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  if (raw.length !== 65 || !jwk.d) throw new Error("Clé inattendue");
  return { publicKey: base64url(raw), privateKey: jwk.d };
}

function CopyField({ label, name, value, secret }: { label: string; name: string; value: string; secret?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [shown, setShown] = useState(!secret);
  return <div className="vapid-field">
    <div className="vapid-field-head"><b>{label}</b><code>{name}</code></div>
    <div className="vapid-field-row">
      <input readOnly value={shown ? value : "•".repeat(24)} aria-label={name} onFocus={event => shown && event.currentTarget.select()} />
      {secret && <button type="button" className="button secondary" onClick={() => setShown(value => !value)}>{shown ? "Masquer" : "Afficher"}</button>}
      <button type="button" className="button primary" onClick={async () => {
        try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setShown(true); }
      }}>{copied ? "Copiée" : "Copier"}</button>
    </div>
  </div>;
}

export function VapidKeyGenerator() {
  const [keys, setKeys] = useState<Keys | null>(null);
  const [error, setError] = useState("");
  return <div className="vapid-generator form-stack">
    {!keys && <button type="button" className="button primary" onClick={async () => {
      setError("");
      try { setKeys(await createKeys()); } catch { setError("Ce navigateur ne sait pas créer les clés. Essaie avec Chrome ou Safari à jour."); }
    }}>Créer les clés</button>}
    {error && <div className="error-box">{error}</div>}
    {keys && <>
      <CopyField label="Clé publique" name="NEXT_PUBLIC_VAPID_PUBLIC_KEY" value={keys.publicKey} />
      <CopyField label="Clé privée (secrète)" name="VAPID_PRIVATE_KEY" value={keys.privateKey} secret />
      <ol className="vapid-steps">
        <li>Dans Vercel, ouvre le projet <b>aedbvt</b>, puis <b>Settings</b> et <b>Environment Variables</b>.</li>
        <li>Ajoute <code>NEXT_PUBLIC_VAPID_PUBLIC_KEY</code> avec la clé publique, pour <b>Production</b> et <b>Preview</b>.</li>
        <li>Ajoute <code>VAPID_PRIVATE_KEY</code> avec la clé privée, coche <b>Sensitive</b>, pour <b>Production</b> et <b>Preview</b>.</li>
        <li>Enregistre, puis préviens-moi pour que je redéploie l’application.</li>
      </ol>
      <p className="muted">Ces clés ne sont enregistrées nulle part : si tu quittes la page avant de les coller, il suffit d’en créer de nouvelles. Ne partage jamais la clé privée.</p>
    </>}
  </div>;
}
