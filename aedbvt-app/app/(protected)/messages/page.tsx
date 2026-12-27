import { redirect } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { loadInbox } from "@/lib/inbox";
import { MessageInbox } from "@/components/message-inbox";
import { UiIcon } from "@/components/ui-icon";
import "@/app/msg.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Messages" };

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  const { erreur } = await searchParams;
  const context = await getAccessContext();
  if (!context.user) redirect("/login?next=/messages");
  if (!context.allowed) redirect("/access-denied");
  const inbox = await loadInbox(context.supabase, context.user.id);

  return <section className="page msg-app is-list">
    {erreur && <p className="msg-alert" role="alert">{erreur}</p>}
    <MessageInbox inbox={inbox}/>
    <div className="msg-blank"><span aria-hidden="true"><UiIcon name="chat"/></span><h2>Choisissez une discussion</h2><p>Vos messages privés ne sont lus que par vous et la personne à qui vous écrivez.</p></div>
  </section>;
}
