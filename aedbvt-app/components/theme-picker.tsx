"use client";

import { useEffect, useState } from "react";
import { THEME_KEY, applyTheme, readTheme, type ThemeChoice } from "@/lib/theme";

const CHOICES: [ThemeChoice, string][] = [["light", "Clair"], ["dark", "Sombre"], ["auto", "Automatique"]];

/** Choix du thème dans Mon espace. Rien n’est envoyé au serveur : le choix reste sur ce téléphone. */
export function ThemePicker() {
  const [choice, setChoice] = useState<ThemeChoice>("light");

  useEffect(() => { setChoice(readTheme()); }, []);

  useEffect(() => {
    if (choice !== "auto" || !window.matchMedia) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => applyTheme("auto");
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [choice]);

  function pick(next: ThemeChoice) {
    setChoice(next);
    try {
      if (next === "light") localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, next);
    } catch {}
    applyTheme(next);
  }

  return <article className="panel no-print theme-picker" id="affichage">
    <div className="panel-head"><div><span className="eyebrow">Affichage</span><h2>Thème de l’application</h2></div></div>
    <p className="muted">Le mode sombre repose les yeux le soir et économise la batterie sur beaucoup de téléphones. Automatique suit le réglage du téléphone.</p>
    <div className="segmented" role="group" aria-label="Thème de l’application">
      {CHOICES.map(([value, label]) => <button key={value} type="button" aria-pressed={choice === value} onClick={() => pick(value)}>{label}</button>)}
    </div>
    <small className="form-hint">Ce choix est gardé sur cet appareil.</small>
  </article>;
}
