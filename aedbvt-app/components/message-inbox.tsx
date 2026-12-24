"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/avatar";
import { UiIcon } from "@/components/ui-icon";
import { normalizeSearch } from "@/lib/navigation";
import type { Inbox } from "@/lib/inbox";
import { startConversation } from "@/app/(protected)/messages/actions";
import "@/app/chat.css";
import "@/app/msg.css";

/** Liste des discussions : recherche, membres à portée de pouce, salon général épinglé, conversations privées. */
export function MessageInbox({ inbox, activeId }: { inbox: Inbox; activeId?: string }) {
  const [query, setQuery] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const unread = inbox.rows.filter(row => row.unread > 0).length;
  const needle = normalizeSearch(query);
  const rows = useMemo(() => inbox.rows.filter(row => (!unreadOnly || row.unread > 0) && (!needle || normalizeSearch(row.name).includes(needle))), [inbox.rows, needle, unreadOnly]);
  const found = needle ? inbox.people.filter(person => normalizeSearch(person.full_name).includes(needle) && !rows.some(row => row.name === person.full_name)) : [];

  return <aside className="msg-inbox" aria-label="Discussions">
    <header>
      <h1>Messages</h1>
      <Link className="msg-new" href="/people" aria-label="Nouveau message"><UiIcon name="pencil"/></Link>
    </header>
    <label className="msg-search"><UiIcon name="search"/><span className="sr-only">Rechercher</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Rechercher un membre"/></label>
    <div className="msg-list">
      {!needle && inbox.people.length > 0 && <div className="msg-people" aria-label="Écrire à un membre">
        {inbox.people.map(person => <form action={startConversation} key={person.id}>
          <input type="hidden" name="profile_id" value={person.id}/>
          <button type="submit"><Avatar name={person.full_name} url={person.avatar_url} size={56}/><span>{person.full_name.split(/\s+/)[0]}</span></button>
        </form>)}
      </div>}
      {unread > 0 && <div className="msg-filters" role="group" aria-label="Filtrer">
        <button type="button" aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>Toutes</button>
        <button type="button" aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>Non lues <b>{unread}</b></button>
      </div>}
      {!needle && !unreadOnly && <Link href="/chat" className={`msg-row${activeId === "general" ? " is-active" : ""}`} aria-current={activeId === "general" ? "page" : undefined}>
        <span className="msg-room-icon" aria-hidden="true"><UiIcon name="users"/></span>
        <span className="msg-row-text"><b>Salon général</b><span>{inbox.room?.preview || "Tous les membres de l’association"}</span></span>
        <span className="msg-row-meta">{inbox.room && <time dateTime={inbox.room.date}>{inbox.room.when}</time>}<UiIcon name="pin"/></span>
      </Link>}
      {rows.map(row => <Link key={row.id} href={`/messages/${row.id}`} className={`msg-row${row.unread ? " is-unread" : ""}${activeId === row.id ? " is-active" : ""}`} aria-current={activeId === row.id ? "page" : undefined}>
        <Avatar name={row.name} url={row.avatar} size={54}/>
        <span className="msg-row-text"><b>{row.name}</b><span>{row.mine && <UiIcon name="checks" className={row.read ? "is-read" : undefined}/>}{row.voice && <UiIcon name="mic"/>}{row.preview}</span></span>
        <span className="msg-row-meta"><time dateTime={row.date}>{row.when}</time>{row.unread > 0 && <i aria-label={`${row.unread} non lu${row.unread > 1 ? "s" : ""}`}>{row.unread > 9 ? "9+" : row.unread}</i>}</span>
      </Link>)}
      {found.map(person => <form action={startConversation} key={person.id}>
        <input type="hidden" name="profile_id" value={person.id}/>
        <button type="submit" className="msg-row"><Avatar name={person.full_name} url={person.avatar_url} size={54}/><span className="msg-row-text"><b>{person.full_name}</b><span>Écrire un message</span></span></button>
      </form>)}
      {!rows.length && !found.length && (needle || unreadOnly
        ? <p className="msg-none">Aucun résultat.</p>
        : <p className="msg-none">{inbox.unavailable ? "La messagerie privée n’est pas encore activée." : "Touchez la photo d’un membre pour lui écrire. Vous deux seuls lirez la conversation."}</p>)}
    </div>
  </aside>;
}
