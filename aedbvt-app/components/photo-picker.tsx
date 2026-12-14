"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { UiIcon } from "@/components/ui-icon";
import { cropSquare } from "@/lib/square-image";

/**
 * Choix d’une photo : appareil photo intégré à l’application, ou image du téléphone.
 * L’appareil photo s’ouvre dans l’application (sans passer par l’appli Caméra du téléphone),
 * ce qui évite que le téléphone ferme et relance l’application pendant la prise de vue.
 * Avant l’envoi, un aperçu recadré en carré permet de valider ou de recommencer.
 */
export function PhotoPicker({ onPick, disabled, trigger, triggerClassName, facing = "user", title = "Photo" }: {
  onPick: (file: File) => void | Promise<void>; disabled?: boolean; trigger: ReactNode; triggerClassName?: string; facing?: "user" | "environment"; title?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const fallbackCamera = useRef<HTMLInputElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [mode, setMode] = useState<"menu" | "camera" | "preview">("menu");
  const [shot, setShot] = useState<File | null>(null);
  const [shotUrl, setShotUrl] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  function stopCamera() {
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
  }
  function clearShot() {
    if (shotUrl) URL.revokeObjectURL(shotUrl);
    setShot(null); setShotUrl("");
  }
  function open() { setMode("menu"); setError(""); clearShot(); dialog.current?.showModal(); }
  function close() { stopCamera(); clearShot(); dialog.current?.close(); }
  useEffect(() => () => stopCamera(), []);

  async function prepare(file?: File | Blob | null) {
    if (!file) return;
    if (file.type && !file.type.startsWith("image/")) { setError("Choisissez une image."); return; }
    setWorking(true); setError("");
    try {
      const square = await cropSquare(file, 720);
      clearShot();
      setShot(square); setShotUrl(URL.createObjectURL(square)); setMode("preview");
      if (!dialog.current?.open) dialog.current?.showModal();
    } catch { setError("Cette image n’a pas pu être lue. Essayez-en une autre."); }
    finally { setWorking(false); }
  }

  async function startCamera() {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) { fallbackCamera.current?.click(); return; }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
      setMode("camera");
      requestAnimationFrame(() => { if (video.current) { video.current.srcObject = stream.current; void video.current.play().catch(() => undefined); } });
    } catch {
      setError("L’appareil photo n’est pas accessible. Autorisez la caméra, ou choisissez une photo depuis le téléphone.");
    }
  }

  function capture() {
    const element = video.current;
    if (!element || !element.videoWidth) return;
    const side = Math.min(element.videoWidth, element.videoHeight);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.min(side, 1080);
    const context = canvas.getContext("2d")!;
    if (facing === "user") { context.translate(canvas.width, 0); context.scale(-1, 1); } // même sens que l’aperçu miroir
    context.drawImage(element, (element.videoWidth - side) / 2, (element.videoHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => { canvas.width = canvas.height = 0; stopCamera(); void prepare(blob); }, "image/jpeg", 0.9);
  }

  async function confirm() {
    if (!shot) return;
    const file = shot;
    close();
    await onPick(file);
  }

  return <>
    <button type="button" className={triggerClassName} disabled={disabled} onClick={open}>{trigger}</button>
    <input ref={gallery} type="file" accept="image/*" hidden onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; void prepare(file); }}/>
    <input ref={fallbackCamera} type="file" accept="image/*" capture={facing} hidden onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; void prepare(file); }}/>
    <dialog ref={dialog} className="sheet photo-picker" aria-label={title} onClose={() => { stopCamera(); clearShot(); }} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="sheet-body">
      <header className="sheet-head"><div><h2>{title}</h2></div><button type="button" className="icon-button" aria-label="Fermer" onClick={close}><UiIcon name="close"/></button></header>
      <div className="sheet-content">
      {mode === "menu" && <div className="photo-picker-menu">
        <button type="button" className="photo-picker-choice" onClick={() => void startCamera()} disabled={working}><UiIcon name="camera"/><span><b>Prendre une photo</b><small>Avec l’appareil photo, sans quitter l’application</small></span></button>
        <button type="button" className="photo-picker-choice" onClick={() => gallery.current?.click()} disabled={working}><UiIcon name="image"/><span><b>Choisir depuis le téléphone</b><small>Galerie, fichiers ou photos déjà prises</small></span></button>
        {working && <p className="muted">Préparation de la photo…</p>}
      </div>}
      {mode === "camera" && <div className="photo-picker-camera">
        <div className="photo-picker-frame"><video ref={video} playsInline muted className={facing === "user" ? "is-mirror" : ""}/></div>
        <div className="form-actions"><button type="button" className="button primary" onClick={capture}><UiIcon name="camera"/>Prendre la photo</button><button type="button" className="button secondary" onClick={() => { stopCamera(); setMode("menu"); }}>Retour</button></div>
      </div>}
      {mode === "preview" && shotUrl && <div className="photo-picker-camera">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <div className="photo-picker-frame"><img src={shotUrl} alt="Aperçu recadré"/></div>
        <small className="muted">La photo est recadrée en carré, centrée sur le visage.</small>
        <div className="form-actions"><button type="button" className="button primary" onClick={() => void confirm()}><UiIcon name="check"/>Utiliser cette photo</button><button type="button" className="button secondary" onClick={() => { clearShot(); setMode("menu"); }}>Changer</button></div>
      </div>}
      {error && <p className="field-error" role="alert">{error}</p>}
      </div>
      </div>
    </dialog>
  </>;
}
