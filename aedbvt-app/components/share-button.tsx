"use client";

import { useState } from "react";
import { UiIcon } from "@/components/ui-icon";

/**
 * Partage en un geste. Sur téléphone, la feuille de partage du système s’ouvre
 * (WhatsApp, Messenger, SMS…). Ailleurs, WhatsApp s’ouvre avec le message déjà écrit.
 * Rien ne part sans que le membre choisisse lui-même le destinataire.
 */
export function ShareButton({ title, text, url, label = "Partager", className = "button secondary", compact = false }: {
  title: string; text?: string; url?: string; label?: string; className?: string; compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  function absolute() {
    const base = window.location.origin;
    if (!url) return window.location.href;
    return url.startsWith("http") ? url : base + (url.startsWith("/") ? url : "/" + url);
  }

  async function share() {
    const link = absolute();
    const message = [text || title, link].filter(Boolean).join("\n");
    const nav = navigator as Navigator & { share?: (data: ShareData) => Promise<void> };
    if (typeof nav.share === "function") {
      try { await nav.share({ title, text: text || title, url: link }); return; }
      catch (error) { if ((error as DOMException)?.name === "AbortError") return; }
    }
    const opened = window.open("https://wa.me/?text=" + encodeURIComponent(message), "_blank", "noopener");
    if (!opened) {
      try { await navigator.clipboard.writeText(message); setCopied(true); setTimeout(() => setCopied(false), 2200); } catch { /* rien */ }
    }
  }

  return <button type="button" className={className} onClick={share} aria-label={compact ? `${label} « ${title} »` : undefined} title={compact ? label : undefined}>
    <UiIcon name="share"/>{!compact && (copied ? "Lien copié" : label)}
  </button>;
}

/** Lien WhatsApp direct (sans feuille système), pour les boutons « Envoyer sur WhatsApp ». */
export function WhatsappShareLink({ text, url, label = "WhatsApp", className = "button secondary" }: { text: string; url: string; label?: string; className?: string }) {
  const href = "https://wa.me/?text=" + encodeURIComponent(text + "\n" + url);
  return <a className={className} href={href} target="_blank" rel="noreferrer noopener"><UiIcon name="whatsapp"/>{label}</a>;
}
