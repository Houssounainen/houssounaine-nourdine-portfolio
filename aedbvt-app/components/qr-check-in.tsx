"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import jsQR from "jsqr";
import { UiIcon } from "@/components/ui-icon";
import { checkInMember, type CheckInResult } from "@/app/(protected)/agenda/presence/actions";

type Member = { id: string; full_name: string; member_number: string | null };
const OFFLINE_MESSAGE = "Hors connexion : présence non enregistrée. Réessayez quand le réseau revient.";
const OFFLINE = { ok: false, message: OFFLINE_MESSAGE } as CheckInResult;

type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };

/**
 * Scanner de présence : la caméra lit le QR de la carte de membre et pointe aussitôt.
 * BarcodeDetector quand le téléphone le propose (Android/Chrome), sinon décodage jsQR.
 * Un même QR n’est relu qu’après 4 secondes pour éviter les doubles pointages.
 */
export function QrCheckIn({ kind, targetId, members }: { kind: "event" | "meeting"; targetId: string; members: Member[] }) {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const lastScan = useRef<{ value: string; at: number }>({ value: "", at: 0 });
  const busy = useRef(false);
  const [active, setActive] = useState(false);
  const [result, setResult] = useState<CheckInResult | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [pending, startTransition] = useTransition();

  function stop() {
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    setActive(false);
  }
  useEffect(() => {
    // Onglet masqué ou téléphone verrouillé : on coupe la caméra pour la batterie et la vie privée.
    const onHide = () => { if (document.visibilityState === "hidden") stop(); };
    document.addEventListener("visibilitychange", onHide);
    return () => { document.removeEventListener("visibilitychange", onHide); stop(); };
  }, []);

  /** Pointe sans jamais laisser une coupure réseau passer sous silence. */
  async function send(qr: string | null, memberId: string | null): Promise<CheckInResult> {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return OFFLINE;
    try { return await checkInMember(kind, targetId, qr, memberId); }
    catch { return OFFLINE; }
  }

  function feedback(next: CheckInResult) {
    setResult(next);
    try { navigator.vibrate?.(next.ok ? (next.already ? [60, 60, 60] : 120) : [200, 80, 200]); } catch { /* rien */ }
    if (next.ok) router.refresh();
  }

  async function handle(value: string) {
    const now = Date.now();
    if (busy.current || (value === lastScan.current.value && now - lastScan.current.at < 4000)) return;
    lastScan.current = { value, at: now };
    busy.current = true;
    try {
      const next = await send(value, null);
      // Échec réseau : le même QR peut être relu tout de suite.
      if (!next.ok && next.message === OFFLINE_MESSAGE) lastScan.current = { value: "", at: 0 };
      feedback(next);
    }
    finally { busy.current = false; }
  }

  async function start() {
    setCameraError(null);
    setResult(null);
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      stream.current = media;
      const el = video.current!;
      el.srcObject = media;
      await el.play();
      setActive(true);
      const Native = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
      const detector = Native ? new Native({ formats: ["qr_code"] }) : null;
      const tick = async () => {
        if (!stream.current) return;
        try {
          if (el.readyState >= 2) {
            if (detector) {
              const codes = await detector.detect(el);
              if (codes[0]?.rawValue) await handle(codes[0].rawValue);
            } else if (canvas.current) {
              const c = canvas.current;
              const w = 360, h = Math.round(360 * (el.videoHeight / el.videoWidth || 0.75));
              c.width = w; c.height = h;
              const ctx = c.getContext("2d", { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(el, 0, 0, w, h);
                const code = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
                if (code?.data) await handle(code.data);
              }
            }
          }
        } catch { /* image suivante */ }
        if (stream.current) setTimeout(tick, detector ? 180 : 260);
      };
      tick();
    } catch (error) {
      const name = (error as DOMException)?.name;
      setCameraError(name === "NotAllowedError" ? "La caméra a été refusée. Autorisez-la dans les réglages du navigateur, ou pointez à la main ci-dessous." : "Caméra indisponible sur cet appareil. Pointez à la main ci-dessous.");
      stop();
    }
  }

  const q = query.trim().toLocaleLowerCase("fr");
  const matches = q.length >= 2 ? members.filter(m => (m.full_name + " " + (m.member_number || "")).toLocaleLowerCase("fr").includes(q)).slice(0, 6) : [];

  return <div className="qr-checkin">
    <div className={`qr-stage${active ? " is-live" : ""}`}>
      <video ref={video} playsInline muted aria-label="Image de la caméra"/>
      <canvas ref={canvas} hidden/>
      {!active && <div className="qr-stage-idle"><span className="icon-tile solid lg" style={{ "--tile": "var(--ok)" } as React.CSSProperties}><UiIcon name="camera"/></span><p>Visez le QR de la carte de membre : la présence s’enregistre toute seule.</p></div>}
      {active && <span className="qr-frame" aria-hidden="true"/>}
    </div>
    <div className="qr-controls">
      {!active ? <button type="button" className="button primary" onClick={start}><UiIcon name="camera"/>Ouvrir la caméra</button> : <button type="button" className="button secondary" onClick={stop}>Arrêter la caméra</button>}
    </div>
    {cameraError && <p className="form-hint is-warning" role="status">{cameraError}</p>}
    <div className={`qr-result${result ? (result.ok ? (result.already ? " is-already" : " is-ok") : " is-error") : ""}`} role="status" aria-live="assertive">
      {result?.ok && <><UiIcon name={result.already ? "info" : "check"}/><div><b>{result.name}</b><small>{result.already ? "Déjà pointé" : "Présence enregistrée"}{result.number ? " · " + result.number : ""}{result.status !== "active" ? " · adhésion non active" : ""}</small></div></>}
      {result && !result.ok && <><UiIcon name="close"/><div><b>Non pointé</b><small>{result.message}</small></div></>}
      {!result && <small>En attente d’un scan…</small>}
    </div>
    <div className="qr-manual">
      <label>Pointer à la main (oubli de carte)<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Nom ou numéro de membre" autoComplete="off"/></label>
      {matches.length > 0 && <ul>{matches.map(m => <li key={m.id}><span><b>{m.full_name}</b><small>{m.member_number || "—"}</small></span>
        <button type="button" className="button secondary" disabled={pending} onClick={() => startTransition(async () => { const next = await send(null, m.id); feedback(next); if (next.ok) setQuery(""); })}>Pointer</button></li>)}</ul>}
    </div>
  </div>;
}
