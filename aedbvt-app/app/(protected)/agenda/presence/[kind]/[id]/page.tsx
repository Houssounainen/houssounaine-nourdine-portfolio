import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { UiIcon } from "@/components/ui-icon";
import { QrCheckIn } from "@/components/qr-check-in";
import { removeCheckIn } from "../../actions";

const TZ = "Indian/Antananarivo";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PresencePage({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  if (!["event", "meeting"].includes(kind) || !UUID.test(id)) notFound();
  const { allowed, supabase, user } = await getAccessContext("staff");
  if (!user) redirect("/login");
  if (!allowed) notFound();

  const target = kind === "event"
    ? (await supabase.from("events").select("id,title,starts_at,location").eq("id", id).maybeSingle()).data
    : (await supabase.from("meetings").select("id,title,starts_at,location").eq("id", id).maybeSingle()).data;
  if (!target) notFound();

  const [{ data: checkins, error }, { data: members }, registrations] = await Promise.all([
    supabase.from("attendance_checkins").select("id,member_id,method,checked_in_at").eq("target_kind", kind).eq("target_id", id).order("checked_in_at", { ascending: false }),
    supabase.from("members").select("id,full_name,member_number,status").neq("status", "inactive").order("full_name"),
    kind === "event"
      ? supabase.from("event_registrations").select("user_id", { count: "exact", head: true }).eq("event_id", id).eq("status", "going")
      : supabase.from("meeting_attendance").select("user_id", { count: "exact", head: true }).eq("meeting_id", id).eq("status", "confirmed"),
  ]);
  const ready = !error;
  const byId = new Map((members || []).map(m => [m.id, m]));
  const path = `/agenda/presence/${kind}/${id}`;
  const when = new Date(target.starts_at).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: TZ });
  const list = checkins || [];

  return <section className="page presence-page">
    <header className="page-header hm-page-head">
      <span className="icon-tile solid lg" style={{ "--tile": "var(--ok)" } as React.CSSProperties}><UiIcon name="check"/></span>
      <div><h1>Présences · {target.title}</h1><p>{kind === "event" ? "Événement" : "Réunion"} · {when}{target.location ? " · " + target.location : ""}</p></div>
      <div className="header-actions"><Link className="button secondary" href="/agenda">← Agenda</Link></div>
    </header>

    <div className="mg-stats stat-grid">
      <article><small>Présents pointés</small><strong>{list.length}</strong><span>{list.filter(r => r.method === "qr").length} par QR</span></article>
      <article><small>{kind === "event" ? "Inscrits" : "Ont confirmé"}</small><strong>{registrations.count ?? 0}</strong><span>avant le rendez-vous</span></article>
      <article><small>Membres actifs</small><strong>{(members || []).filter(m => m.status === "active").length}</strong><span>taux {members?.length ? Math.round(list.length / Math.max(1, (members || []).filter(m => m.status === "active").length) * 100) : 0} %</span></article>
    </div>

    {!ready && <article className="panel warning"><p>La présence par QR sera disponible dès la mise à jour de la base de données.</p></article>}

    <div className="content-grid">
      <article className="panel">
        <span className="eyebrow">Scanner</span><h2>Pointer les arrivées</h2>
        <QrCheckIn kind={kind as "event" | "meeting"} targetId={id} members={(members || []).map(m => ({ id: m.id, full_name: m.full_name, member_number: m.member_number }))}/>
      </article>
      <article className="panel list-card">
        <header><h2>Liste des présents</h2><span className="muted">{list.length}</span></header>
        {list.map(row => {
          const member = byId.get(row.member_id);
          return <div className="list-row is-static" key={row.id}>
            <span className="row-icon"><UiIcon name={row.method === "qr" ? "camera" : "pencil"}/></span>
            <div><b>{member?.full_name || "Membre"}</b><small>{member?.member_number || "—"} · {new Date(row.checked_in_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: TZ })} · {row.method === "qr" ? "QR" : "à la main"}</small></div>
            <form action={removeCheckIn}><input type="hidden" name="id" value={row.id}/><input type="hidden" name="path" value={path}/><button className="icon-button" aria-label={`Retirer ${member?.full_name || "ce membre"}`}><UiIcon name="trash"/></button></form>
          </div>;
        })}
        {!list.length && <p className="list-empty">Personne n’est encore pointé.</p>}
      </article>
    </div>
  </section>;
}

export const metadata = { title: "Présences" };
