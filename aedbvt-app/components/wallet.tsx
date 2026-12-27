"use client";

import Link from "next/link";
import { useEffect, useState, type PointerEvent, type ReactNode } from "react";
import { UiIcon, type IconName } from "@/components/ui-icon";
import "@/app/wallet.css";

const KEY = "aedbvt-montants";
export const ar = (value: number) => `${Math.round(value).toLocaleString("fr-FR")} Ar`;
const compact = (value: number) => new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 }).format(value);

/** Œil du portefeuille : masque tous les montants de l’écran, choix gardé sur ce téléphone. */
function AmountsToggle() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let saved = false;
    try { saved = localStorage.getItem(KEY) === "masques"; } catch { /* stockage refusé : montants visibles */ }
    setHidden(saved);
    document.documentElement.toggleAttribute("data-hide-amounts", saved);
  }, []);
  function toggle() {
    const next = !hidden;
    setHidden(next);
    document.documentElement.toggleAttribute("data-hide-amounts", next);
    try { localStorage.setItem(KEY, next ? "masques" : "visibles"); } catch { /* idem */ }
  }
  return <button type="button" className="wallet-eye" onClick={toggle} aria-pressed={hidden} aria-label={hidden ? "Afficher les montants" : "Masquer les montants"}><UiIcon name={hidden ? "eyeOff" : "eye"}/></button>;
}

export type WalletPoint = { label: string; value: number };

/** Bandeau sombre du portefeuille : solde, variation, courbe et actions rondes. */
export function WalletHero({ label, value, unit = "Ar", delta, deltaLabel, points, chartLabel, actions, children }: {
  label: string; value: number; unit?: string; delta?: number; deltaLabel?: string; points?: WalletPoint[]; chartLabel?: string; actions?: ReactNode; children?: ReactNode;
}) {
  return <section className="wallet-hero" aria-label={label}>
    <div className="wallet-top"><span>{label}</span><AmountsToggle/></div>
    <p className="wallet-balance amt"><b>{Math.round(value).toLocaleString("fr-FR")}</b> <span>{unit}</span></p>
    {delta !== undefined && <p className={`wallet-delta${delta > 0 ? " is-up" : delta < 0 ? " is-down" : ""}`}><span className="amt">{delta > 0 ? "+ " : delta < 0 ? "− " : ""}{ar(Math.abs(delta))}</span> {deltaLabel}</p>}
    {points && points.length > 1 && <BalanceChart points={points} label={chartLabel || "Évolution du solde"}/>}
    {children}
    {actions && <div className="wallet-actions">{actions}</div>}
  </section>;
}

export function WalletAction({ href, icon, label }: { href: string; icon: IconName; label: string }) {
  return <Link className="wallet-action" href={href}><span><UiIcon name={icon}/></span>{label}</Link>;
}

/** Contenu d’un bouton rond quand l’action ouvre un formulaire (déclencheur d’une Sheet). */
export function WalletActionFace({ icon, label }: { icon: IconName; label: string }) {
  return <><span><UiIcon name={icon}/></span>{label}</>;
}

const W = 600, H = 150, PAD = 12;

function BalanceChart({ points, label }: { points: WalletPoint[]; label: string }) {
  const [active, setActive] = useState<number | null>(null);
  const values = points.map(point => point.value);
  const low = Math.min(...values), high = Math.max(...values);
  const x = (index: number) => index / (points.length - 1) * W;
  const y = (value: number) => high === low ? H / 2 : PAD + (high - value) / (high - low) * (H - PAD * 2);
  const line = points.map((point, index) => `${index ? "L" : "M"}${x(index).toFixed(1)} ${y(point.value).toFixed(1)}`).join("");
  const shown = active === null ? null : points[active];

  function move(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    setActive(Math.max(0, Math.min(points.length - 1, Math.round((event.clientX - box.left) / box.width * (points.length - 1)))));
  }

  return <figure className="wallet-chart">
    <div onPointerMove={move} onPointerDown={move} onPointerLeave={() => setActive(null)} role="img" aria-label={`${label} : de ${ar(points[0].value)} (${points[0].label}) à ${ar(points[points.length - 1].value)} (${points[points.length - 1].label})`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <path className="wallet-area" d={`${line}L${W} ${H}L0 ${H}Z`}/>
        <path className="wallet-line" d={line} vectorEffect="non-scaling-stroke"/>
      </svg>
      {shown && active !== null && <>
        <i className="wallet-cross" style={{ left: `${x(active) / W * 100}%` }}/>
        <i className="wallet-dot" style={{ left: `${x(active) / W * 100}%`, top: `${y(shown.value) / H * 100}%` }}/>
        <span className="wallet-tip" style={{ left: `clamp(64px, ${x(active) / W * 100}%, calc(100% - 64px))` }}><b className="amt">{ar(shown.value)}</b>{shown.label}</span>
      </>}
    </div>
    <figcaption><span>{points[0].label}</span><span>{points[points.length - 1].label}</span></figcaption>
  </figure>;
}

export type MonthFlow = { label: string; income: number; expense: number };

/** Entrées au-dessus de la ligne, sorties en dessous : la position suffit à les distinguer sans la couleur. */
export function MonthFlows({ months }: { months: MonthFlow[] }) {
  const [active, setActive] = useState(months.length - 1);
  const top = Math.max(1, ...months.map(month => Math.max(month.income, month.expense)));
  const shown = months[Math.min(active, months.length - 1)];
  return <div className="flows">
    <div className="flows-legend" aria-live="polite">
      <b>{shown.label}</b>
      <span><i className="is-in" aria-hidden="true"/>Entrées <strong className="amt">{ar(shown.income)}</strong></span>
      <span><i className="is-out" aria-hidden="true"/>Sorties <strong className="amt">{ar(shown.expense)}</strong></span>
    </div>
    <div className="flows-plot">
      <span className="flows-scale amt" aria-hidden="true">{compact(top)}</span>
      {months.map((month, index) => <button type="button" key={month.label} className={index === active ? "is-on" : undefined} onClick={() => setActive(index)} onPointerEnter={() => setActive(index)} onFocus={() => setActive(index)}
        aria-label={`${month.label} : entrées ${ar(month.income)}, sorties ${ar(month.expense)}`}>
        <span className="up"><i style={{ height: `${month.income / top * 100}%` }}/></span>
        <span className="down"><i style={{ height: `${month.expense / top * 100}%` }}/></span>
        <small>{month.label.slice(0, /^jui/.test(month.label) ? 4 : 3)}</small>
      </button>)}
    </div>
  </div>;
}

/** Liste de comptes façon « actifs » : part de chaque compte dans la caisse. */
export function AssetList({ title, accounts, total }: { title: string; accounts: { name: string; kind: string; balance: number }[]; total: number }) {
  return <section className="panel assets">
    <h2>{title}</h2>
    {accounts.map(account => <div className="asset" key={account.name}>
      <span className="asset-mark" aria-hidden="true">{account.name.trim().slice(0, 1).toUpperCase()}</span>
      <span className="asset-name"><b>{account.name}</b><small>{account.kind}</small></span>
      <span className="asset-value"><b className="amt">{ar(account.balance)}</b><small>{total > 0 && account.balance > 0 ? `${Math.round(account.balance / total * 100)} %` : "—"}</small></span>
    </div>)}
    {!accounts.length && <p className="muted">Aucun compte de trésorerie n’est ouvert.</p>}
  </section>;
}
