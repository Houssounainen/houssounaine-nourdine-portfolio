"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { uploadImage } from "@/lib/media";
import { UiIcon } from "@/components/ui-icon";
import { toast } from "@/components/toaster";
import { uploadAvatar } from "@/lib/square-image";
import { PhotoPicker } from "@/components/photo-picker";

/** Photo d’identité de la carte : recadrée en carré, compressée, stockée dans un espace privé. */
export function MemberPhoto({ url, name, editable = true, syncAvatar = true, saveAction }: { url: string | null; name: string; editable?: boolean; syncAvatar?: boolean; /** Enregistre la photo sur une autre fiche que la sienne (administration). Renvoie un message d’erreur ou null. */ saveAction?: (path: string) => Promise<string | null> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(url);

  /** Reçoit une photo déjà recadrée et allégée par le sélecteur. */
  async function onFile(square: File) {
    setBusy(true); setError("");
    const local = URL.createObjectURL(square);
    try {
      setPreview(local);
      const { path } = await uploadImage(square, { bucket: "identity-photos", folder: "card", maxSize: 720 });
      if (saveAction) {
        const failure = await saveAction(path);
        if (failure) throw new Error(failure);
      } else {
        const { error: rpcError } = await createClient().rpc("set_my_member_photo", { p_path: path });
        if (rpcError) throw new Error("La photo n’a pas pu être associée à votre fiche.");
      }
      // La même photo devient la photo de profil visible dans la discussion, le fil, le marché…
      if (syncAvatar) await uploadAvatar(square).catch(() => undefined);
      toast("Photo enregistrée");
      router.refresh();
    } catch (cause) {
      setPreview(url);
      URL.revokeObjectURL(local);
      setError(cause instanceof Error ? cause.message : "Échec de l’envoi.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="member-photo">
    <div className={`member-photo-frame${busy ? " is-busy" : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {preview ? <img src={preview} alt={`Photo d’identité de ${name}`}/> : <UiIcon name="user"/>}
    </div>
    {editable && <PhotoPicker title="Photo de la carte" triggerClassName="member-photo-edit no-print" disabled={busy} onPick={onFile}
      trigger={<><UiIcon name="camera"/><span>{busy ? "Envoi…" : preview ? "Changer" : "Ajouter une photo"}</span></>}/>}
    {error && <p className="field-error no-print" role="alert">{error}</p>}
  </div>;
}
