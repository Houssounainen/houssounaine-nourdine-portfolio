"use client";

import { useEffect, useState } from "react";
import { PAGES_CACHE, OFFLINE_FLAG_URL } from "@/lib/data-saver";

const LABELS: Record<string, string> = {
  "/": "Accueil", "/association": "L’association", "/news": "Actualités", "/events": "Événements", "/soutiens": "Soutiens",
  "/dashboard": "Mon accueil", "/agenda": "Agenda", "/announcements": "Annonces", "/me/card": "Ma carte de membre", "/polls": "Sondages", "/entraide": "Entraide",
};

/** Liste des pages encore lisibles sans réseau. */
export function OfflineSavedPages() {
  const [pages, setPages] = useState<string[]>([]);
  useEffect(() => {
    caches.open(PAGES_CACHE).then(cache => cache.keys()).then(keys => {
      setPages(keys.map(k => new URL(k.url).pathname).filter(p => p !== OFFLINE_FLAG_URL && p !== "/offline"));
    }).catch(() => setPages([]));
  }, []);
  if (!pages.length) return null;
  return <div className="offline-saved">
    <b>Encore lisible sans réseau</b>
    <ul>{pages.sort().map(p => <li key={p}><a href={p}>{LABELS[p] ?? decodeURIComponent(p.replace(/^\/news\//, "Actualité : "))}</a></li>)}</ul>
  </div>;
}
