import Link from "next/link";
import { notFound } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { ROLE_LABELS, normalizeRole, type AppRole } from "@/lib/access";
import { ROLE_MISSIONS, WORK_ROLES, toolsForRole, roleForPost } from "@/lib/role-catalog";
import { PageIcon } from "@/components/manage/page-icon";
import { UiIcon } from "@/components/ui-icon";
import { Avatar } from "@/components/avatar";
import { ConfirmButton } from "@/components/confirm-button";
import { createAdminClient } from "@/lib/supabase/admin";
import { assignRole, handoverRole, reactivateAccount, restoreMember } from "./actions";

export const dynamic = "force-dynamic";

const TRASH_DAYS = 30;
/** La suppression depuis l’application existe depuis cette date ; les nettoyages plus anciens n’y figurent pas. */
const TRASH_START = "2026-12-14T09:00:00Z";
const TZ = "Indian/Antananarivo";
const when = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TZ });

type Profile = { id: string; full_name: string | null; role: string; active: boolean | null; avatar_url: string | null };

/** Rôles et accès : qui fait quoi, passation, comptes désactivés, corbeille et journal. */
export default async function RolesPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const query = await searchParams;
  const context = await getAccessContext("admin_manage");
  if (!context.allowed || !context.user) notFound();
  const { supabase, user } = context;

  const cutoff = new Date(Date.now() - TRASH_DAYS * 86400000).toISOString();
  const since = cutoff > TRASH_START ? cutoff : TRASH_START;
  const [{ data: profiles }, { data: members }, { data: posts }, { data: deletions }, { data: journal }, { data: markers }] = await Promise.all([
    supabase.from("profiles").select("id,full_name,role,active,avatar_url").order("full_name"),
    supabase.from("members").select("id,full_name,profile_id,status"),
    supabase.from("organization_positions").select("slug,title,member_id").order("sort_order"),
    supabase.from("audit_logs").select("id,actor_id,record_id,old_data,created_at").eq("table_name", "members").eq("action", "DELETE").gte("created_at", since).order("created_at", { ascending: false }).limit(100),
    supabase.from("audit_logs").select("id,actor_id,table_name,action,record_id,old_data,new_data,created_at").or("table_name.eq.profiles,and(table_name.eq.members,action.in.(TRASH,RESTORE))").order("created_at", { ascending: false }).limit(20),
    supabase.from("audit_logs").select("record_id,actor_id").eq("table_name", "members").eq("action", "TRASH").gte("created_at", since),
  ]);
  const deletedBy = new Map((markers || []).map(m => [m.record_id as string, m.actor_id as string | null]));

  const accounts = (profiles || []) as Profile[];
  const byId = new Map(accounts.map(p => [p.id, p]));
  const memberByProfile = new Map((members || []).filter(m => m.profile_id).map(m => [m.profile_id as string, m]));
  const memberIds = new Set((members || []).map(m => m.id));
  const nameOf = (id: string | null | undefined) => (id && (byId.get(id)?.full_name || memberByProfile.get(id)?.full_name)) || "Quelqu’un";
  const active = accounts.filter(p => p.active !== false);
  const disabled = accounts.filter(p => p.active === false);

  // Corbeille : dernière suppression de chaque fiche qui n’est pas revenue.
  const seen = new Set<string>();
  const trash = (deletions || []).filter(entry => {
    if (!entry.record_id || memberIds.has(entry.record_id) || seen.has(entry.record_id)) return false;
    seen.add(entry.record_id);
    return true;
  });
  const canRestoreFully = Boolean(createAdminClient());

  const people = (list: Profile[]) => list.map(p => <option key={p.id} value={p.id}>{p.full_name || "Sans nom"} · {ROLE_LABELS[normalizeRole(p.role)]}</option>);

  return <section className="page roles-page">
    <header className="page-header">
      <div><PageIcon href="/admin"/><h1>Rôles et accès</h1><p>Qui fait quoi dans l’application, passations, comptes désactivés et corbeille.</p></div>
      <Link className="button secondary" href="/admin">← Paramètres</Link>
    </header>

    {query.saved && <article className="panel"><span className="badge ok">Fait</span><p>{query.saved}</p></article>}
    {query.error && <div className="error-box">{query.error}</div>}

    <div className="roles-grid">
      {WORK_ROLES.map(role => {
        const holders = active.filter(p => normalizeRole(p.role) === role);
        const info = ROLE_MISSIONS[role];
        const tools = toolsForRole(role);
        const candidates = active.filter(p => normalizeRole(p.role) !== role && p.id !== user.id);
        return <article className={"panel role-card role-" + role} key={role}>
          <header><span className="eyebrow">{holders.length} titulaire{holders.length > 1 ? "s" : ""}</span><h2>{info.title}</h2><p>{info.mission}</p></header>
          <ul className="role-tools">{tools.slice(0, role === "admin" ? 8 : 10).map(tool => <li key={tool.href}><Link href={tool.href}><UiIcon name={tool.icon}/>{tool.label}</Link></li>)}{role === "admin" && <li><span>+ tous les autres outils</span></li>}</ul>
          <ul className="role-holders">
            {holders.map(p => <li key={p.id}>
              <Avatar name={p.full_name || "?"} url={p.avatar_url} size={30}/>
              <span><b>{p.full_name || "Sans nom"}</b>{memberByProfile.get(p.id) ? <Link href={"/members/" + memberByProfile.get(p.id)!.id}>Fiche</Link> : <small>Sans fiche membre</small>}</span>
              {p.id === user.id ? <small className="muted">Toi · protégé</small> : <form action={assignRole}><input type="hidden" name="profile_id" value={p.id}/><input type="hidden" name="role" value="membre"/><ConfirmButton className="button ghost-link" message={`Retirer le rôle ${ROLE_LABELS[role]} à ${p.full_name} ? Il redeviendra simple membre.`}>Retirer</ConfirmButton></form>}
            </li>)}
            {!holders.length && <li className="muted">Personne pour l’instant.</li>}
          </ul>
          <form action={assignRole} className="role-assign">
            <input type="hidden" name="role" value={role}/>
            <label><span className="sr-only">Membre à nommer {info.title}</span><select name="profile_id" required defaultValue=""><option value="" disabled>Nommer un membre…</option>{people(candidates)}</select></label>
            {role === "admin"
              ? <ConfirmButton className="button secondary" message="Donner tous les accès administrateur à ce membre ? Il pourra aussi changer les rôles des autres.">Nommer</ConfirmButton>
              : <button className="button secondary" type="submit">Nommer</button>}
          </form>
        </article>;
      })}
    </div>

    <div className="content-grid">
      <article className="panel form-stack">
        <div><span className="eyebrow">Fin de mandat</span><h2>Passation</h2><p className="muted">Le rôle passe d’une personne à l’autre en une étape. L’ancien titulaire redevient membre et garde son compte.</p></div>
        <form action={handoverRole} className="form-stack">
          <label>Ancien titulaire<select name="from_profile" required defaultValue=""><option value="" disabled>Choisir…</option>{people(active.filter(p => normalizeRole(p.role) !== "membre" && p.id !== user.id))}</select></label>
          <label>Nouveau titulaire<select name="to_profile" required defaultValue=""><option value="" disabled>Choisir…</option>{people(active.filter(p => p.id !== user.id))}</select></label>
          <label>Poste de l’organigramme (facultatif)<select name="post_slug" defaultValue=""><option value="">Ne pas toucher à l’organigramme</option>{(posts || []).filter(p => p.slug !== "ag").map(p => <option key={p.slug} value={p.slug}>{p.title}{roleForPost(p.slug) ? " · rôle " + ROLE_LABELS[roleForPost(p.slug) as AppRole] : ""}</option>)}</select></label>
          <ConfirmButton className="button primary" message="Faire la passation ? Le nouveau titulaire reçoit le rôle et l’ancien redevient membre.">Faire la passation</ConfirmButton>
        </form>
      </article>

      <article className="panel">
        <div><span className="eyebrow">Accès coupés</span><h2>Comptes désactivés</h2></div>
        <ul className="role-holders">
          {disabled.map(p => <li key={p.id}>
            <Avatar name={p.full_name || "?"} url={p.avatar_url} size={30}/>
            <span><b>{p.full_name || "Sans nom"}</b><small>{ROLE_LABELS[normalizeRole(p.role)]}{memberByProfile.get(p.id) ? "" : " · fiche supprimée"}</small></span>
            <form action={reactivateAccount}><input type="hidden" name="profile_id" value={p.id}/><button className="button secondary" type="submit"><UiIcon name="check"/>Réactiver</button></form>
          </li>)}
          {!disabled.length && <li className="muted">Aucun compte désactivé.</li>}
        </ul>
      </article>
    </div>

    <article className="panel" id="corbeille">
      <div className="panel-head"><div><span className="eyebrow">{TRASH_DAYS} derniers jours</span><h2>Corbeille des membres</h2></div></div>
      <p className="muted">Une fiche supprimée peut être restaurée avec ses cotisations, ses demandes et son poste. Son compte de connexion est réactivé s’il existe encore.{canRestoreFully ? "" : " Sur cette version d’essai, la restauration est limitée."}</p>
      <ul className="role-holders">
        {trash.map(entry => {
          const old = (entry.old_data || {}) as Record<string, string | null>;
          return <li key={entry.id}>
            <Avatar name={old.full_name || "?"} size={30}/>
            <span><b>{old.full_name || "Sans nom"}</b><small>{old.member_number || "Sans numéro"} · supprimé le {when(entry.created_at)}{deletedBy.get(entry.record_id!) ? " par " + nameOf(deletedBy.get(entry.record_id!)) : ""}</small></span>
            <form action={restoreMember}><input type="hidden" name="log_id" value={entry.id}/><ConfirmButton className="button secondary" message={`Restaurer la fiche de ${old.full_name} ?`}><UiIcon name="share"/>Restaurer</ConfirmButton></form>
          </li>;
        })}
        {!trash.length && <li className="muted">La corbeille est vide.</li>}
      </ul>
    </article>

    <article className="panel">
      <div className="panel-head"><div><span className="eyebrow">Traçabilité</span><h2>Journal des rôles et accès</h2></div><Link className="button secondary" href="/admin/audit">Journal complet →</Link></div>
      <ul className="role-journal">
        {(journal || []).map(entry => {
          const after = (entry.new_data || {}) as Record<string, unknown>;
          const before = (entry.old_data || {}) as Record<string, unknown>;
          let line: string;
          if (entry.table_name === "members" && entry.action === "TRASH") line = `a supprimé la fiche de ${after.full_name || "un membre"}`;
          else if (entry.table_name === "members") line = `a restauré la fiche de ${after.full_name || "un membre"}`;
          else {
            const who = nameOf(entry.record_id);
            const handover = String(after.note || "").startsWith("Passation") ? "passation : " : "";
            line = after.role && after.role !== before.role
              ? (after.role === "membre" ? `${handover || "a retiré son rôle : "}${who} redevient membre` : `${handover || "a nommé "}${who} ${handover ? "devient " : ""}${ROLE_LABELS[normalizeRole(String(after.role))]}`)
              : after.active === true ? `a réactivé le compte de ${who}` : after.active === false ? `a désactivé le compte de ${who}` : `a modifié le compte de ${who}`;
          }
          return <li key={entry.id}><time dateTime={entry.created_at}>{when(entry.created_at)}</time><span><b>{nameOf(entry.actor_id)}</b> {line}</span></li>;
        })}
        {!journal?.length && <li className="muted">Rien pour l’instant.</li>}
      </ul>
    </article>
  </section>;
}

export const metadata = { title: "Rôles et accès" };
