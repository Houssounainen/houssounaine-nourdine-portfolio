import Link from "next/link";
import { redirect } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { listConversations } from "@/lib/messages";
import { relativeTime } from "@/lib/format";
import { Avatar } from "@/components/avatar";
import { UiIcon } from "@/components/ui-icon";
import "@/app/messages.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Messages" };

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  const { erreur } = await searchParams;
  const context = await getAccessContext();
  if (!context.user) redirect("/login?next=/messages");
  if (!context.allowed) redirect("/access-denied");
  const viewerId = context.user.id;
  const { conversations, unavailable } = await listConversations(context.supabase, viewerId);
  const unreadTotal = conversations.reduce((sum, item) => sum + item.unread, 0);

  return <section className="page dm-page">
    <header className="page-header">
      <div><h1>Messages</h1><p>{unreadTotal ? `${unreadTotal} message${unreadTotal > 1 ? "s" : ""} non lu${unreadTotal > 1 ? "s" : ""}` : "Vos conversations privées avec les membres."}</p></div>
      <Link className="button primary" href="/people"><UiIcon name="plus"/>Nouveau message</Link>
    </header>

    {erreur && <p className="dm-alert" role="alert">{erreur}</p>}
    {unavailable && <p className="dm-alert" role="status">La messagerie privée n’est pas encore activée sur la base de données.</p>}

    <article className="panel dm-inbox">
      {conversations.map(item => {
        const mine = item.lastMessage?.author_id === viewerId;
        const preview = item.lastMessage ? `${mine ? "Vous : " : ""}${item.lastMessage.body}` : "Aucun message pour l’instant.";
        return <Link key={item.id} href={`/messages/${item.id}`} className={`dm-inbox-row${item.unread ? " is-unread" : ""}`}>
          <Avatar name={item.other.full_name} url={item.other.avatar_url} size={46}/>
          <span className="dm-inbox-text">
            <b>{item.other.full_name}</b>
            <span>{preview}</span>
          </span>
          <span className="dm-inbox-meta">
            <time dateTime={item.updatedAt}>{relativeTime(item.updatedAt)}</time>
            {item.unread > 0 && <i aria-label={`${item.unread} non lu${item.unread > 1 ? "s" : ""}`}>{item.unread > 9 ? "9+" : item.unread}</i>}
          </span>
        </Link>;
      })}
      {!conversations.length && !unavailable && <div className="soc-empty">
        <span className="icon-tile lg solid" style={{ "--tile": "var(--ok)" } as React.CSSProperties}><UiIcon name="mail"/></span>
        <h3>Aucune conversation</h3>
        <p>Ouvrez le profil d’un membre depuis l’annuaire et touchez « Envoyer un message ». Seuls vous et ce membre pourrez lire la conversation.</p>
        <Link className="button secondary" href="/people"><UiIcon name="users"/>Ouvrir l’annuaire</Link>
      </div>}
    </article>
  </section>;
}
