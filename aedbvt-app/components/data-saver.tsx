"use client";

import { useEffect, useState } from "react";
import { UiIcon } from "@/components/ui-icon";
import { LITE_KEY, OFFLINE_KEY, PAGES_CACHE, OFFLINE_FLAG_URL, claimOfflinePages, setOfflinePages } from "@/lib/data-saver";

type Mode = "auto" | "on" | "off";

/** Panneau « Économie de données » de Mon espace. */
export function DataSaverToggle() {
  const [mode, setMode] = useState<Mode>("auto");
  const [offline, setOffline] = useState(false);
  const [pages, setPages] = useState(0);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const v = localStorage.getItem(LITE_KEY);
    setMode(v === "1" ? "on" : v === "0" ? "off" : "auto");
    setOffline(localStorage.getItem(OFFLINE_KEY) === "1");
    const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    setSlow(Boolean(c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ""))));
    countPages();
  }, []);

  async function countPages() {
    try { const keys = await (await caches.open(PAGES_CACHE)).keys(); setPages(keys.filter(k => !k.url.endsWith(OFFLINE_FLAG_URL)).length); } catch { setPages(0); }
  }

  function apply(next: Mode) {
    setMode(next);
    if (next === "auto") localStorage.removeItem(LITE_KEY); else localStorage.setItem(LITE_KEY, next === "on" ? "1" : "0");
    const lite = next === "on" || (next === "auto" && slow);
    if (lite) document.documentElement.dataset.lite = "1"; else delete document.documentElement.dataset.lite;
  }

  async function toggleOffline() {
    const next = !offline;
    setOffline(next);
    await setOfflinePages(next);
    countPages();
  }

  const effective = mode === "on" || (mode === "auto" && slow);
  return <article className="panel no-print data-saver" id="donnees">
    <div className="panel-head"><div><span className="eyebrow">Forfait internet</span><h2>Économie de données</h2></div><span className={"badge" + (effective ? " ok" : "")}>{effective ? "Active" : "Désactivée"}</span></div>
    <p className="muted">Les photos du fil, des actualités et de la boutique sont masquées et les animations coupées : les pages se chargent bien plus vite. Idéal avec un petit forfait ou une connexion faible.</p>
    <div className="segmented" role="group" aria-label="Économie de données">
      {([["auto", "Automatique"], ["on", "Toujours"], ["off", "Jamais"]] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={mode === value} onClick={() => apply(value)}>{label}</button>)}
    </div>
    {mode === "auto" && <small className="form-hint">{slow ? "Votre connexion est lente ou en mode économie : le mode est activé automatiquement." : "Activé automatiquement si le téléphone signale une connexion lente."}</small>}
    <label className="checkbox-row data-saver-offline">
      <input type="checkbox" checked={offline} onChange={toggleOffline}/>
      <span><b>Garder mes pages pour le hors connexion</b><small>Agenda, annonces, sondages, entraide et ma carte de membre restent lisibles sans internet. Jamais les finances ni les fiches des membres. Effacé à la déconnexion.{offline ? ` ${pages} page${pages > 1 ? "s" : ""} enregistrée${pages > 1 ? "s" : ""}.` : ""}</small></span>
    </label>
  </article>;
}

/** Bandeau discret quand la connexion tombe. */
export function OfflineBanner({ userId }: { userId?: string }) {
  const [online, setOnline] = useState(true);
  useEffect(() => { if (userId) void claimOfflinePages(userId); }, [userId]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  if (online) return null;
  return <div className="offline-banner" role="status"><UiIcon name="bolt"/>Hors connexion : vous voyez la dernière version enregistrée. Tout se mettra à jour au retour du réseau.</div>;
}
