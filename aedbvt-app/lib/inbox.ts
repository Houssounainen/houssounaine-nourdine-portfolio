import type { SupabaseClient } from "@supabase/supabase-js";
import { relativeTime } from "@/lib/format";
import { listConversations } from "@/lib/messages";

export type InboxPerson = { id: string; full_name: string; avatar_url: string | null };
export type InboxRow = { id: string; name: string; avatar: string | null; preview: string; mine: boolean; read: boolean; voice: boolean; unread: number; date: string; when: string };
export type Inbox = { rows: InboxRow[]; people: InboxPerson[]; room: { preview: string; date: string; when: string } | null; unavailable: boolean };

/** Colonne de gauche de la messagerie : salon général, conversations privées et raccourcis vers les membres. */
export async function loadInbox(supabase: SupabaseClient, viewerId: string): Promise<Inbox> {
  const [{ conversations, unavailable }, { data: lastRoom }, { data: members }] = await Promise.all([
    listConversations(supabase, viewerId),
    supabase.from("chat_messages").select("author_id,author_name,body,created_at,deleted_at").order("created_at", { ascending: false }).limit(1),
    supabase.rpc("list_people", { p_query: null, p_limit: 24 }),
  ]);
  const last = (lastRoom || [])[0] as { author_id: string; author_name: string; body: string; created_at: string; deleted_at: string | null } | undefined;
  return {
    unavailable,
    rows: conversations.map(item => ({
      id: item.id, name: item.other.full_name, avatar: item.other.avatar_url, unread: item.unread,
      preview: item.lastMessage?.body || "Dites bonjour",
      mine: item.lastMessage?.author_id === viewerId, read: Boolean(item.lastMessage?.read_at), voice: Boolean(item.lastMessage?.audio_path),
      date: item.updatedAt, when: relativeTime(item.updatedAt),
    })),
    people: ((Array.isArray(members) ? members : []) as InboxPerson[]).filter(person => person.id !== viewerId).map(({ id, full_name, avatar_url }) => ({ id, full_name, avatar_url })),
    room: last ? { preview: `${last.author_id === viewerId ? "Vous" : last.author_name.split(/\s+/)[0]} : ${last.deleted_at ? "message retiré" : last.body}`, date: last.created_at, when: relativeTime(last.created_at) } : null,
  };
}

/** Les colonnes audio existent-elles ? Sinon le micro reste visible mais explique qu’il n’est pas activé. */
export async function voiceReady(supabase: SupabaseClient) {
  const { error } = await supabase.from("direct_messages").select("audio_path").limit(1);
  return !error;
}
