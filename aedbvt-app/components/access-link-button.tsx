"use client";

import { useState, useTransition } from "react";
import { UiIcon } from "@/components/ui-icon";

/**
 * Crée côté serveur un lien d’accès à usage unique (aucun email envoyé) et l’affiche pour le copier
 * ou le partager (WhatsApp, SMS…). Le membre l’ouvre, puis choisit son mot de passe.
 */
export function AccessLinkButton({ memberId, action, label = "Copier le lien d’invitation", compact = false }: {
  memberId: string;
  action: (memberId: string) => Promise<{ link?: string; error?: string }>;
  label?: string;
  compact?: boolean;
}) {
  const [pending, start] = useTransition();
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const create = () => start(async () => {
    setError(null); setCopied(false);
    const result = await action(memberId);
    if (result.error || !result.link) { setLink(null); setError(result.error || "Le lien n’a pas pu être créé."); return; }
    setLink(result.link);
    try { await navigator.clipboard.writeText(result.link); setCopied(true); } catch { /* copie manuelle via le champ */ }
  });

  const copy = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link); setCopied(true); } catch { setCopied(false); }
  };

  const share = async () => {
    if (!link || !navigator.share) return;
    try { await navigator.share({ title: "Ton accès AEDBVT", text: "Voici ton lien pour créer ton mot de passe et accéder à l’application AEDBVT :", url: link }); } catch { /* partage annulé */ }
  };

  return <div className={"access-link" + (compact ? " is-compact" : "")}>
    <button className="button secondary" type="button" onClick={create} disabled={pending}>
      <UiIcon name="link"/>{pending ? "Création du lien…" : link ? "Régénérer le lien" : label}
    </button>
    {link && <div className="access-link-result">
      <input readOnly value={link} aria-label="Lien d’invitation" onFocus={event => event.currentTarget.select()}/>
      <div>
        <button className="button primary" type="button" onClick={copy}><UiIcon name="check"/>{copied ? "Lien copié" : "Copier"}</button>
        {typeof navigator !== "undefined" && "share" in navigator && <button className="button secondary" type="button" onClick={share}><UiIcon name="share"/>Partager</button>}
      </div>
      <small>Lien personnel à usage unique, valable environ 1 heure. Il ouvre la page où le membre choisit son mot de passe. Un nouveau lien remplace l’ancien.</small>
    </div>}
    {error && <p className="field-error" role="alert">{error}</p>}
  </div>;
}
