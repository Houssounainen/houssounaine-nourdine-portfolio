"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { setBrandAsset } from "@/app/(protected)/admin/identite/actions";

/**
 * Prépare une signature ou un cachet : fond blanc retiré (option), bords recadrés,
 * taille limitée, export PNG transparent, puis envoi dans le stockage privé.
 */
async function prepareImage(file: File, removeWhite: boolean, maxSide: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const img = ctx.getImageData(0, 0, w, h);
  const px = img.data;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (removeWhite) {
        const light = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        // Blanc et gris très clair (papier) → transparent ; fondu doux sur les bords du trait.
        if (light >= 215) px[i + 3] = 0;
        else if (light > 160) px[i + 3] = Math.round(px[i + 3] * (215 - light) / 55);
      }
      if (px[i + 3] > 24) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) throw new Error("L’image semble vide après le retrait du fond.");
  ctx.putImageData(img, 0, 0);
  const pad = 6;
  const cx = Math.max(0, minX - pad), cy = Math.max(0, minY - pad);
  const cw = Math.min(w, maxX + pad + 1) - cx, ch = Math.min(h, maxY + pad + 1) - cy;
  const out = Math.min(1, maxSide / Math.max(cw, ch));
  const final = document.createElement("canvas");
  final.width = Math.round(cw * out); final.height = Math.round(ch * out);
  final.getContext("2d")!.drawImage(canvas, cx, cy, cw, ch, 0, 0, final.width, final.height);
  canvas.width = canvas.height = 0;
  return new Promise((resolve, reject) => final.toBlob(blob => blob ? resolve(blob) : reject(new Error("Conversion impossible.")), "image/png"));
}

export function BrandAssetUploader({ slot, label, hasFile }: { slot: string; label: string; hasFile: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [removeWhite, setRemoveWhite] = useState(true);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(""); setBusy(true);
    try {
      if (!file.type.startsWith("image/")) throw new Error("Choisissez une image (PNG, JPG ou WebP).");
      const blob = await prepareImage(file, removeWhite, slot === "stamp" ? 900 : 1000);
      const path = `${slot}/${Date.now()}.png`;
      const { error: upload } = await createClient().storage.from("branding").upload(path, blob, { contentType: "image/png", upsert: false });
      if (upload) throw new Error("Envoi impossible : " + upload.message);
      const result = await setBrandAsset(slot, path);
      if (result?.error) throw new Error(result.error);
      startTransition(() => router.refresh());
    } catch (cause) {
      setError((cause as Error).message || "Envoi impossible.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return <div className="brand-uploader">
    <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event => onFile(event.target.files?.[0])}/>
    <button type="button" className="button" disabled={busy || pending} onClick={() => input.current?.click()}>
      {busy || pending ? "Envoi…" : hasFile ? "Remplacer" : "Ajouter " + label}
    </button>
    <label className="brand-check"><input type="checkbox" checked={removeWhite} onChange={event => setRemoveWhite(event.target.checked)}/> Retirer le fond blanc</label>
    {error && <p className="form-error">{error}</p>}
  </div>;
}
