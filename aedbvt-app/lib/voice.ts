"use client";

import { createClient } from "@/lib/supabase/client";

/** Bucket privé créé par la migration 039. */
export const VOICE_BUCKET = "voice-messages";
export const VOICE_MAX_SECONDS = 180;
/** Texte gardé dans le message : lisible dans la liste, les exports et les anciennes versions de l’appli. */
export const VOICE_BODY = "Message vocal";

export type VoiceClip = { blob: Blob; seconds: number; peaks: number[] };
export type VoiceFields = { audio_path: string; audio_seconds: number; audio_peaks: number[] };
export type WithVoice = { audio_path?: string | null; audio_seconds?: number | null; audio_peaks?: number[] | null };

const EXTENSIONS: Record<string, string> = { "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg" };

/** Envoie l’enregistrement dans le dossier du membre. Seuls les destinataires peuvent l’écouter (règles de la base). */
export async function uploadVoice(clip: VoiceClip, folder: string): Promise<VoiceFields> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Votre session a expiré. Reconnectez-vous.");
  const type = clip.blob.type.split(";")[0] || "audio/webm";
  const path = `${user.id}/${folder}/${crypto.randomUUID()}.${EXTENSIONS[type] || "webm"}`;
  const { error } = await supabase.storage.from(VOICE_BUCKET).upload(path, clip.blob, { contentType: type, upsert: false });
  if (error) throw new Error("Le message vocal n’a pas pu partir. Vérifiez votre connexion.");
  return { audio_path: path, audio_seconds: clip.seconds, audio_peaks: clip.peaks };
}

/** Retire l’enregistrement si le message n’a pas pu être créé, ou quand son auteur le supprime. */
export async function discardVoice(path: string) {
  await createClient().storage.from(VOICE_BUCKET).remove([path]).catch(() => undefined);
}

export async function voiceUrl(path: string) {
  const { data } = await createClient().storage.from(VOICE_BUCKET).createSignedUrl(path, 3600);
  return data?.signedUrl || null;
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** Ramène les niveaux captés à 40 barres (4 à 100). */
export function toPeaks(levels: number[], count = 40) {
  if (!levels.length) return Array.from({ length: count }, () => 8);
  const top = Math.max(...levels, 1);
  return Array.from({ length: count }, (_, index) => {
    const from = Math.floor(index * levels.length / count);
    const slice = levels.slice(from, Math.max(from + 1, Math.floor((index + 1) * levels.length / count)));
    return Math.max(4, Math.min(100, Math.round(Math.max(...slice) / top * 100)));
  });
}
