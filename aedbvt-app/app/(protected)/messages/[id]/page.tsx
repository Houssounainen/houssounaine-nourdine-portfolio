import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { getConversation } from "@/lib/messages";
import { ROLE_LABELS, normalizeRole } from "@/lib/access";
import { Avatar } from "@/components/avatar";
import { UiIcon } from "@/components/ui-icon";
import { DirectThread } from "@/components/direct-thread";
import { MessageInbox } from "@/components/message-inbox";
import { loadInbox, voiceReady } from "@/lib/inbox";
import "@/app/msg.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Conversation" };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await getAccessContext();
  if (!context.user) redirect(`/login?next=/messages/${id}`);
  if (!context.allowed) redirect("/access-denied");
  if (!uuid.test(id)) notFound();

  // Les règles de la base ne renvoient la conversation qu’à ses deux participants.
  const data = await getConversation(context.supabase, id, context.user.id);
  if (!data) notFound();
  await context.supabase.rpc("mark_direct_conversation_read", { p_conversation: id });

  const [inbox, voice] = await Promise.all([loadInbox(context.supabase, context.user.id), voiceReady(context.supabase)]);

  return <section className="page msg-app is-open">
    <MessageInbox inbox={inbox} activeId={id}/>
    <div className="msg-thread">
      <header className="msg-thread-head">
        <Link className="msg-back" href="/messages" aria-label="Retour aux messages"><UiIcon name="arrow"/></Link>
        <Link className="msg-thread-who" href={`/people/${data.other.id}`}>
          <Avatar name={data.other.full_name} url={data.other.avatar_url} size={44}/>
          <span><b>{data.other.full_name}</b><small>{ROLE_LABELS[normalizeRole(data.other.role)]} · Voir le profil</small></span>
        </Link>
      </header>
      <DirectThread key={id} conversationId={id} viewerId={context.user.id} otherName={data.other.full_name} initialMessages={data.messages} voiceReady={voice}/>
    </div>
  </section>;
}
