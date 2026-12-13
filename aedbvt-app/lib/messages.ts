import type { SupabaseClient } from "@supabase/supabase-js";
import { getPeople, type Person } from "@/lib/people";

export const DM_MAX_LENGTH = 2000;

export type DirectMessage = { id: string; conversation_id: string; author_id: string; body: string; created_at: string; read_at: string | null };
export type ConversationRow = { id: string; member_a: string; member_b: string; created_at: string; last_message_at: string | null };
export type ConversationSummary = {
  id: string;
  other: Person;
  lastMessage: DirectMessage | null;
  unread: number;
  updatedAt: string;
};

export const otherMember = (row: ConversationRow, viewerId: string) => row.member_a === viewerId ? row.member_b : row.member_a;

const fallbackPerson = (id: string): Person => ({ id, full_name: "Membre AEDBVT", avatar_url: null, role: "membre" });

/** Boîte de réception : seules les conversations de l’appelant reviennent (règles de la base). */
export async function listConversations(supabase: SupabaseClient, viewerId: string) {
  const { data: rows, error } = await supabase
    .from("direct_conversations")
    .select("id,member_a,member_b,created_at,last_message_at")
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(100);
  if (error) return { conversations: [] as ConversationSummary[], unavailable: true };
  const conversations = (rows || []) as ConversationRow[];
  if (!conversations.length) return { conversations: [] as ConversationSummary[], unavailable: false };

  const ids = conversations.map(row => row.id);
  const [people, { data: recent }, { data: unreadRows }] = await Promise.all([
    getPeople(supabase, conversations.map(row => otherMember(row, viewerId))),
    supabase.from("direct_messages").select("id,conversation_id,author_id,body,created_at,read_at").in("conversation_id", ids).order("created_at", { ascending: false }).limit(400),
    supabase.from("direct_messages").select("conversation_id").in("conversation_id", ids).neq("author_id", viewerId).is("read_at", null),
  ]);

  const last = new Map<string, DirectMessage>();
  for (const message of (recent || []) as DirectMessage[]) if (!last.has(message.conversation_id)) last.set(message.conversation_id, message);
  const unread = new Map<string, number>();
  for (const row of (unreadRows || []) as { conversation_id: string }[]) unread.set(row.conversation_id, (unread.get(row.conversation_id) || 0) + 1);

  return {
    unavailable: false,
    conversations: conversations.map(row => {
      const otherId = otherMember(row, viewerId);
      return {
        id: row.id,
        other: people.get(otherId) || fallbackPerson(otherId),
        lastMessage: last.get(row.id) || null,
        unread: unread.get(row.id) || 0,
        updatedAt: row.last_message_at || row.created_at,
      };
    }),
  };
}

export async function getConversation(supabase: SupabaseClient, id: string, viewerId: string) {
  const { data: row } = await supabase.from("direct_conversations").select("id,member_a,member_b,created_at,last_message_at").eq("id", id).maybeSingle();
  if (!row) return null;
  const conversation = row as ConversationRow;
  const otherId = otherMember(conversation, viewerId);
  const [people, { data: messages }] = await Promise.all([
    getPeople(supabase, [otherId]),
    supabase.from("direct_messages").select("id,conversation_id,author_id,body,created_at,read_at").eq("conversation_id", id).order("created_at", { ascending: false }).limit(200),
  ]);
  return {
    conversation,
    other: people.get(otherId) || fallbackPerson(otherId),
    messages: ((messages || []) as DirectMessage[]).reverse(),
  };
}

export function dmErrorMessage(code: string | undefined) {
  if (!code) return "Le message n’a pas pu être envoyé. Réessayez.";
  if (code.includes("DM_RATE_LIMIT")) return "Patientez une seconde avant d’envoyer un autre message.";
  if (code.includes("DM_RECIPIENT_INACTIVE")) return "Ce compte n’est pas actif pour le moment.";
  if (code.includes("DM_INVALID_RECIPIENT")) return "Vous ne pouvez pas vous écrire à vous-même.";
  if (code.includes("DM_ACCESS_DENIED") || code.includes("row-level security")) return "Vous n’avez pas accès à cette conversation.";
  return "Le message n’a pas pu être envoyé. Réessayez.";
}
