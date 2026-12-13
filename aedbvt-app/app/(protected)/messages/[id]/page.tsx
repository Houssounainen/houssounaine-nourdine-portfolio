import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { getConversation } from "@/lib/messages";
import { ROLE_LABELS, normalizeRole } from "@/lib/access";
import { Avatar } from "@/components/avatar";
import { UiIcon } from "@/components/ui-icon";
import { DirectThread } from "@/components/direct-thread";
import "@/app/messages.css";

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

  return <section className="page dm-page dm-conversation">
    <header className="dm-thread-header panel">
      <Link className="dm-back" href="/messages" aria-label="Retour aux messages"><UiIcon name="arrow" style={{ transform: "rotate(180deg)" }}/></Link>
      <Avatar name={data.other.full_name} url={data.other.avatar_url} size={42} href={`/people/${data.other.id}`}/>
      <div>
        <Link href={`/people/${data.other.id}`}><b>{data.other.full_name}</b></Link>
        <small>{ROLE_LABELS[normalizeRole(data.other.role)]} · <UiIcon name="lock" width={12} height={12}/> Conversation privée</small>
      </div>
    </header>
    <DirectThread conversationId={id} viewerId={context.user.id} otherName={data.other.full_name} initialMessages={data.messages}/>
  </section>;
}
