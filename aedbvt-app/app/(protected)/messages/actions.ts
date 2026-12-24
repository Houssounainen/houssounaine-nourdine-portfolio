"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getAccessContext } from "@/lib/server-access";
import { sendPushToProfiles } from "@/lib/push";
import { sendEmailNotice } from "@/lib/email-notifications";
import type { VoiceFields } from "@/lib/voice";
import { DM_MAX_LENGTH, dmErrorMessage, otherMember, type ConversationRow, type DirectMessage } from "@/lib/messages";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Bouton « Envoyer un message » d’un profil ou d’une fiche membre. */
export async function startConversation(formData: FormData) {
  const other = String(formData.get("profile_id") || "");
  const context = await getAccessContext();
  if (!context.user) redirect("/login?next=/messages");
  if (!context.allowed) redirect("/access-denied");
  if (!uuid.test(other) || other === context.user.id) redirect("/messages");
  const { data, error } = await context.supabase.rpc("start_direct_conversation", { p_other: other });
  if (error || !data) redirect(`/messages?erreur=${encodeURIComponent(dmErrorMessage(error?.message))}`);
  redirect(`/messages/${data}`);
}

export type SendResult = { ok: true; message: DirectMessage } | { ok: false; error: string };

export async function sendDirectMessage(conversationId: string, body: string, voice?: VoiceFields): Promise<SendResult> {
  const text = String(body || "").trim();
  if (!text) return { ok: false, error: "Écrivez un message avant d’envoyer." };
  if (text.length > DM_MAX_LENGTH) return { ok: false, error: `Le message dépasse ${DM_MAX_LENGTH} caractères.` };
  if (!uuid.test(conversationId)) return { ok: false, error: "Conversation introuvable." };

  const context = await getAccessContext();
  if (!context.user || !context.allowed) return { ok: false, error: "Votre session a expiré. Reconnectez-vous." };

  const { data, error } = await context.supabase.from("direct_messages")
    .insert({ conversation_id: conversationId, body: text, ...(voice ? { audio_path: voice.audio_path, audio_seconds: voice.audio_seconds, audio_peaks: voice.audio_peaks } : {}) })
    .select("*")
    .single();
  if (error || !data) return { ok: false, error: dmErrorMessage(error?.message) };

  const { data: row } = await context.supabase.from("direct_conversations").select("id,member_a,member_b,created_at,last_message_at").eq("id", conversationId).maybeSingle();
  if (row) {
    const recipient = otherMember(row as ConversationRow, context.user.id);
    const sender = context.profile?.full_name || "Un membre";
    // Un seul e-mail tant que les messages précédents n’ont pas été lus.
    const { count: pending } = await context.supabase.from("direct_messages").select("id", { count: "exact", head: true })
      .eq("conversation_id", conversationId).eq("author_id", context.user.id).is("read_at", null).neq("id", data.id);
    // Le texte du message ne quitte jamais l’application : l’alerte dit seulement qui écrit.
    await Promise.allSettled([
      sendPushToProfiles([recipient], { title: `Nouveau ${voice ? "vocal" : "message"} de ${sender}`, body: "Ouvrez l’application pour le découvrir.", url: `/messages/${conversationId}`, tag: `dm-${conversationId}` }, "messages"),
      pending ? Promise.resolve(null) : sendEmailNotice([recipient], { subject: `AEDBVT · Nouveau message de ${sender}`, text: `${sender} vous a envoyé un message privé dans l’application de l’association.`, url: `/messages/${conversationId}` }, "messages"),
    ]);
  }
  revalidatePath("/messages");
  return { ok: true, message: data as DirectMessage };
}

export async function markConversationRead(conversationId: string) {
  if (!uuid.test(conversationId)) return;
  const context = await getAccessContext();
  if (!context.user || !context.allowed) return;
  await context.supabase.rpc("mark_direct_conversation_read", { p_conversation: conversationId });
}
