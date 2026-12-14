import Link from "next/link";
import { notFound } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { can, normalizeRole, ROLE_LABELS, type AppRole } from "@/lib/access";
import { MemberPhoto } from "@/components/member-photo";
import { UiIcon } from "@/components/ui-icon";
import { formatAriary, formatDate } from "@/lib/official-documents";
import { deleteMember, setMemberAccess, setMemberPhoto, setMemberStatus, updateMember, updateMemberAccount } from "./actions";
import { MemberActionsMenu } from "@/components/member-actions-menu";
import { createMemberAccessLink, inviteMember } from "../actions";
import { AccessLinkButton } from "@/components/access-link-button";
import { startConversation } from "@/app/(protected)/messages/actions";
import { memberWhatsappMessage, whatsappLink } from "@/lib/whatsapp";
import "@/app/messages.css";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<string, string> = { active: "Actif", pending: "En attente", inactive: "Inactif" };
const DUE_LABELS: Record<string, string> = { due: "À régler", partial: "Partielle", paid: "Réglée", exempt: "Exonérée", overdue: "En retard" };
const ROLES: AppRole[] = ["admin", "bureau", "tresorier", "secretaire", "membre"];

type Due = { id: string; amount_due: number; paid_amount: number; waived_amount: number; status: string; membership_dues_cycles: { label: string; due_on: string | null } | { label: string; due_on: string | null }[] | null };

/** Fiche membre complète : informations modifiables, compte, cotisations, reçus et postes. */
export default async function MemberDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string; invite?: string }> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const context = await getAccessContext("members_manage");
  if (!context.allowed) notFound();
  const { supabase, role, user } = context;

  const { data: member } = await supabase.from("members")
    .select("id,member_number,full_name,village,program,study_level,phone,email,status,joined_at,photo_path,profile_id,invitation_sent_at,account_activated_at")
    .eq("id", id).maybeSingle();
  if (!member) notFound();

  const [{ data: account }, { data: dues }, { data: payments }, { data: positions }, photo] = await Promise.all([
    member.profile_id ? supabase.from("profiles").select("id,role,active,avatar_url").eq("id", member.profile_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("member_dues").select("id,amount_due,paid_amount,waived_amount,status,membership_dues_cycles(label,due_on)").eq("member_id", id).order("created_at", { ascending: false }),
    can(role, "finance_manage")
      ? supabase.from("payments").select("id,amount,method,receipt_number,paid_at,status").eq("member_id", id).order("paid_at", { ascending: false })
      : Promise.resolve({ data: [] as { id: string; amount: number; method: string | null; receipt_number: string | null; paid_at: string | null; status: string }[] }),
    supabase.from("organization_positions").select("slug,title").eq("member_id", id).order("sort_order"),
    member.photo_path ? supabase.storage.from("identity-photos").createSignedUrl(member.photo_path, 3600) : Promise.resolve({ data: null }),
  ]);

  const isAdmin = can(role, "admin_manage");
  const isSelf = member.profile_id === user?.id;
  const savePhoto = setMemberPhoto.bind(null, member.id);
  const totalPaid = (payments || []).filter(p => p.status === "confirmed").reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const totalDue = ((dues || []) as Due[]).reduce((sum, d) => sum + Math.max(0, Number(d.amount_due) - Number(d.paid_amount) - Number(d.waived_amount)), 0);

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://aedbvt-houssounourdine-2288.vercel.app").replace(/\/$/, "");
  const whatsapp = whatsappLink(member.phone, memberWhatsappMessage(member.full_name, appUrl));
  const canMessage = Boolean(member.profile_id && !isSelf && account?.active !== false);

  return <section className="page member-file">
    <header className="page-header">
      <div><Link className="back-link" href="/members">← Membres</Link><h1>{member.full_name}</h1><p>{member.member_number || "Sans numéro"} · {member.village || "Village non renseigné"}</p></div>
      <div className="header-actions">{canMessage && <form action={startConversation}><input type="hidden" name="profile_id" value={member.profile_id!}/><button className="button primary"><UiIcon name="mail"/>Envoyer un message</button></form>}{whatsapp && <a className="button secondary whatsapp-button" href={whatsapp} target="_blank" rel="noreferrer" title="Ouvre WhatsApp avec un message déjà écrit, que vous envoyez vous-même"><UiIcon name="whatsapp"/>WhatsApp</a>}<Link className="button secondary" href={"/members/" + member.id + "/card"}><UiIcon name="shield"/>Carte de membre</Link><span className={"badge mg-status mg-status-" + member.status + (member.status === "active" ? " ok" : "")}>{STATUS_LABELS[member.status] || member.status}</span><MemberActionsMenu member={member} returnTo="record" showEdit={false} accountActive={account ? account.active !== false : null} actions={{ statusAction: setMemberStatus, linkAction: createMemberAccessLink, inviteAction: inviteMember, accessAction: isAdmin && !isSelf ? setMemberAccess : undefined, deleteAction: isAdmin && !isSelf ? deleteMember : undefined }}/></div>
    </header>

    {query.saved && <article className="panel"><span className="badge ok">{query.saved === "nouveau" ? "Membre ajouté" : "Enregistré"}</span><p>{query.saved === "nouveau" ? "La fiche est créée. Crée maintenant son lien d’invitation dans « Accès à l’application » et envoie-le-lui." : query.saved === "compte" ? "Le compte de connexion a été mis à jour." : query.saved === "statut" ? "Le statut d’adhésion a été changé." : "La fiche du membre a été mise à jour."}</p></article>}
    {query.invite === "invited" && <article className="panel"><span className="badge ok">Invitation envoyée</span><p>Le membre a reçu un email pour créer son mot de passe.</p></article>}
    {query.invite === "error" && <div className="error-box">L’email n’a pas pu être envoyé. Utilise plutôt « Copier le lien d’invitation » et envoie-le par WhatsApp ou SMS.</div>}
    {query.error && <div className="error-box">{query.error}</div>}

    <div className="member-file-summary">
      <article className="panel member-file-id">
        <MemberPhoto url={photo.data?.signedUrl || null} name={member.full_name} syncAvatar={false} saveAction={savePhoto}/>
        <dl>
          <div><dt>Numéro</dt><dd>{member.member_number || "—"}</dd></div>
          <div><dt>Adhésion</dt><dd>{formatDate(member.joined_at)}</dd></div>
          <div><dt>Compte</dt><dd>{account ? (account.active ? ROLE_LABELS[normalizeRole(account.role)] : "Désactivé") : member.invitation_sent_at ? "Invité" : "Pas encore de compte"}</dd></div>
          <div><dt>Postes</dt><dd>{positions?.length ? positions.map(p => <Link key={p.slug} href="/organization">{p.title}</Link>) : "—"}</dd></div>
        </dl>
      </article>
      <Link className="panel member-file-stat" href="#cotisations"><small>Reste à régler</small><strong>{formatAriary(totalDue)}</strong><span>Voir les cotisations →</span></Link>
      {can(role, "finance_manage") && <Link className="panel member-file-stat" href="#recus"><small>Total payé</small><strong>{formatAriary(totalPaid)}</strong><span>{payments?.length || 0} reçu{(payments?.length || 0) > 1 ? "s" : ""} →</span></Link>}
      {account && <Link className="panel member-file-stat" href={"/people/" + account.id}><small>Profil public</small><strong><UiIcon name="eye"/></strong><span>Ouvrir le profil →</span></Link>}
    </div>

    <div className="content-grid">
      <form action={updateMember} className="panel form-stack" id="fiche">
        <input type="hidden" name="member_id" value={member.id}/>
        <div><span className="eyebrow">Fiche</span><h2>Modifier les informations</h2></div>
        <label>Nom complet<input name="full_name" defaultValue={member.full_name} required/></label>
        <div className="form-two"><label>N° membre<input name="member_number" defaultValue={member.member_number || ""}/></label><label>Village<select name="village" defaultValue={member.village || "Darsalama"}><option>Darsalama</option><option>Bandrani-Vouani</option></select></label></div>
        <div className="form-two"><label>Filière<input name="program" defaultValue={member.program || ""}/></label><label>Niveau<input name="study_level" defaultValue={member.study_level || ""}/></label></div>
        <div className="form-two"><label>Téléphone<input name="phone" type="tel" defaultValue={member.phone || ""}/></label><label>Email<input name="email" type="email" defaultValue={member.email || ""}/></label></div>
        <div className="form-two"><label>Statut<select name="status" defaultValue={member.status}><option value="active">Actif</option><option value="pending">En attente</option><option value="inactive">Inactif</option></select></label><label>Date d’adhésion<input name="joined_at" type="date" defaultValue={member.joined_at || ""}/></label></div>
        <button className="button primary" type="submit">Enregistrer les modifications</button>
      </form>

      <article className="panel form-stack">
        <div><span className="eyebrow">Accès</span><h2>Compte de connexion</h2></div>
        {!member.account_activated_at && member.status === "active" && member.email && <div className={"member-access-invite" + (query.saved === "nouveau" ? " is-highlighted" : "")}>
          <p>{member.invitation_sent_at ? "Invitation créée le " + formatDate(member.invitation_sent_at) + ". Le membre n’a pas encore choisi son mot de passe." : "Le membre n’a pas encore accès à l’application."} Crée un lien et envoie-le-lui (WhatsApp, SMS…) : il l’ouvre et choisit son mot de passe.</p>
          <AccessLinkButton memberId={member.id} action={createMemberAccessLink} label={member.invitation_sent_at ? "Créer un nouveau lien" : "Copier le lien d’invitation"}/>
          <form action={inviteMember}><input type="hidden" name="member_id" value={member.id}/><input type="hidden" name="return_to" value={"/members/" + member.id}/><button className="button ghost-link" type="submit"><UiIcon name="send"/>Envoyer plutôt par email</button></form>
        </div>}
        {!member.account_activated_at && (member.status !== "active" || !member.email) && <p className="muted">Pour inviter ce membre, {member.status !== "active" ? "passe son statut à « Actif »" : ""}{member.status !== "active" && !member.email ? " et " : ""}{!member.email ? "ajoute son adresse email (elle sert d’identifiant)" : ""} dans le formulaire ci-contre.</p>}
        {member.account_activated_at && <p className="muted">Compte activé le {formatDate(member.account_activated_at)}. Le membre se connecte avec son email et son mot de passe.</p>}
        {account && !isAdmin && <p className="muted">Rôle : <b>{ROLE_LABELS[normalizeRole(account.role)]}</b>. Seul l’administrateur peut le modifier.</p>}
        {account && isAdmin && <form action={updateMemberAccount} className="form-stack">
          <input type="hidden" name="member_id" value={member.id}/>
          <label>Rôle dans l’application<select name="role" defaultValue={normalizeRole(account.role)} disabled={isSelf}>{ROLES.map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></label>
          <label>État du compte<select name="active" defaultValue={account.active ? "true" : "false"} disabled={isSelf}><option value="true">Actif</option><option value="false">Désactivé</option></select></label>
          {isSelf ? <p className="muted">C’est ton propre compte : ton rôle d’administrateur est protégé.</p> : <button className="button secondary" type="submit">Mettre à jour le compte</button>}
        </form>}
      </article>
    </div>

    <article className="panel" id="cotisations">
      <div className="panel-head"><div><span className="eyebrow">Cotisations</span><h2>Suivi des cotisations</h2></div><Link className="button secondary" href="/finance/dues">Gérer les cotisations</Link></div>
      <div className="doc-list">
        {((dues || []) as Due[]).map(due => {
          const cycle = Array.isArray(due.membership_dues_cycles) ? due.membership_dues_cycles[0] : due.membership_dues_cycles;
          const rest = Math.max(0, Number(due.amount_due) - Number(due.paid_amount) - Number(due.waived_amount));
          return <div key={due.id}><span><small>{cycle?.due_on ? "Échéance " + formatDate(cycle.due_on) : "Sans échéance"}</small><b>{cycle?.label || "Cotisation"}</b><em>{DUE_LABELS[due.status] || due.status}{rest > 0 ? " · reste " + formatAriary(rest) : ""}</em></span><strong>{formatAriary(Number(due.amount_due))}</strong></div>;
        })}
        {!dues?.length && <p>Aucune cotisation enregistrée pour ce membre.</p>}
      </div>
    </article>

    {can(role, "finance_manage") && <article className="panel" id="recus">
      <div className="panel-head"><div><span className="eyebrow">Paiements</span><h2>Reçus du membre</h2></div><strong>{formatAriary(totalPaid)}</strong></div>
      <div className="doc-list">
        {(payments || []).map(p => <div key={p.id}><span><small>{formatDate(p.paid_at)} · {p.method || "—"}</small><b>{p.receipt_number || "Reçu"}</b><em>{p.status === "confirmed" ? "Confirmé" : p.status}</em></span><strong>{formatAriary(Number(p.amount))}</strong>{p.status === "confirmed" && <Link className="button secondary" href={"/receipts/" + p.id}><UiIcon name="document"/>Reçu A4</Link>}</div>)}
        {!payments?.length && <p>Aucun paiement enregistré pour ce membre.</p>}
      </div>
    </article>}
  </section>;
}

export const metadata = { title: "Fiche membre" };
