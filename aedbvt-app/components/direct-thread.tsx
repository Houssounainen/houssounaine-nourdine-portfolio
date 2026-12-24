"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { UiIcon } from "@/components/ui-icon";
import { DM_MAX_LENGTH, type DirectMessage } from "@/lib/messages";
import { markConversationRead, sendDirectMessage } from "@/app/(protected)/messages/actions";

type Props = { conversationId: string; viewerId: string; otherName: string; initialMessages: DirectMessage[] };

const ZONE = "Indian/Antananarivo";
const dayLabel = (date: string) => new Date(date).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: ZONE });
const timeLabel = (date: string) => new Date(date).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: ZONE });

function merge(list: DirectMessage[], incoming: DirectMessage[]) {
  const map = new Map(list.map(message => [message.id, message]));
  for (const message of incoming) map.set(message.id, { ...map.get(message.id), ...message });
  return [...map.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export function DirectThread({ conversationId, viewerId, otherName, initialMessages }: Props) {
  const [client] = useState(() => createClient());
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const latest = useRef(initialMessages.at(-1)?.created_at || "");

  useEffect(() => { latest.current = messages.at(-1)?.created_at || latest.current; }, [messages]);
  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [messages.length]);

  const receive = useCallback((incoming: DirectMessage[]) => {
    if (!incoming.length) return;
    setMessages(current => merge(current, incoming));
    if (incoming.some(message => message.author_id !== viewerId) && document.visibilityState === "visible") {
      void markConversationRead(conversationId);
    }
  }, [conversationId, viewerId]);

  // Temps réel : seuls les participants reçoivent les nouveaux messages (règles de la base).
  useEffect(() => {
    const channel = client.channel(`dm-${conversationId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "direct_messages", filter: `conversation_id=eq.${conversationId}` },
        payload => { if (payload.new && "id" in payload.new) receive([payload.new as DirectMessage]); })
      .subscribe();
    return () => { void client.removeChannel(channel); };
  }, [client, conversationId, receive]);

  // Filet de sécurité si le temps réel est coupé (réseau mobile) : relecture toutes les 20 s.
  useEffect(() => {
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      let query = client.from("direct_messages").select("id,conversation_id,author_id,body,created_at,read_at").eq("conversation_id", conversationId).order("created_at").limit(50);
      if (latest.current) query = query.gt("created_at", latest.current);
      const { data } = await query;
      receive((data || []) as DirectMessage[]);
    };
    const timer = window.setInterval(tick, 20000);
    return () => window.clearInterval(timer);
  }, [client, conversationId, receive]);

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);
    let result: Awaited<ReturnType<typeof sendDirectMessage>>;
    try {
      result = await sendDirectMessage(conversationId, text);
    } catch {
      setError("Le message n’a pas pu partir. Vérifiez votre connexion puis réessayez.");
      return;
    } finally {
      setSending(false);
    }
    if (!result.ok) { setError(result.error); return; }
    setDraft("");
    setMessages(current => merge(current, [result.message]));
  }

  function onKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void submit(); }
  }

  const lastMine = [...messages].reverse().find(message => message.author_id === viewerId);

  return <div className="dm-thread panel">
    <div className="dm-scroll" aria-live="polite">
      {!messages.length && <p className="dm-start">Écrivez votre premier message à {otherName}. Seuls vous deux pourrez lire cette conversation.</p>}
      {messages.map((message, index) => {
        const mine = message.author_id === viewerId;
        const newDay = index === 0 || dayLabel(messages[index - 1].created_at) !== dayLabel(message.created_at);
        return <div key={message.id}>
          {newDay && <p className="dm-day">{dayLabel(message.created_at)}</p>}
          <div className={`dm-bubble${mine ? " is-mine" : ""}`}>
            <p>{message.body}</p>
            <time dateTime={message.created_at}>{timeLabel(message.created_at)}</time>
          </div>
          {mine && lastMine?.id === message.id && <small className="dm-seen">{message.read_at ? "Lu" : "Envoyé"}</small>}
        </div>;
      })}
      <div ref={bottom}/>
    </div>
    <form className="dm-composer" onSubmit={submit}>
      {error && <p className="dm-error" role="alert">{error}</p>}
      <textarea value={draft} onChange={event => setDraft(event.target.value.slice(0, DM_MAX_LENGTH))} onKeyDown={onKey}
        rows={1} placeholder={`Message à ${otherName.split(/\s+/)[0]}…`} aria-label={`Message à ${otherName}`} maxLength={DM_MAX_LENGTH}/>
      <button className="button primary" disabled={sending || !draft.trim()} aria-label="Envoyer"><UiIcon name="send"/></button>
    </form>
  </div>;
}
