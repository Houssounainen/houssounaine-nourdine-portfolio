import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/access";
import { addMember, createMemberAccessLink, inviteMember } from "./actions";
import { deleteMember, setMemberAccess, setMemberStatus } from "./[id]/actions";
import { MemberDirectory } from "@/components/member-directory";
import { Sheet } from "@/components/sheet";
import { UiIcon, type IconName } from "@/components/ui-icon";
import { getPeople } from "@/lib/people";
import { PageIcon } from "@/components/manage/page-icon";
import { todayIso } from "@/lib/format";

export default async function MembersPage({
  searchParams,
}:{searchParams:Promise<{created?:string;error?:string;invite?:string;saved?:string;deleted?:string}>}) {
  const params=await searchParams;
  const supabase=await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: profile }, { data: members }] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).single(),
    supabase.from("members").select("id,member_number,full_name,village,program,study_level,phone,email,status,profile_id,invitation_sent_at,account_activated_at").order("full_name"),
  ]);
  if (!can(profile?.role,"members_manage")) notFound();
  const people=await getPeople(supabase,(members||[]).map(member=>member.profile_id));
  const avatars=Object.fromEntries([...people].map(([id,person])=>[id,person.avatar_url]));
  const isAdmin=can(profile?.role,"admin_manage");
  const profileIds=(members||[]).map(member=>member.profile_id).filter((id):id is string=>Boolean(id));
  const {data:accounts}=isAdmin&&profileIds.length?await supabase.from("profiles").select("id,active").in("id",profileIds):{data:[]};
  const accountStates=Object.fromEntries((accounts||[]).map(account=>[account.id,account.active!==false]));
  const list=members||[];
  const stats:{label:string;value:number;tone:string;icon:IconName}[]=[
    {label:"Fiches au registre",value:list.length,tone:"var(--accent)",icon:"users"},
    {label:"Membres actifs",value:list.filter(m=>m.status==="active").length,tone:"var(--ok)",icon:"check"},
    {label:"Comptes activés",value:list.filter(m=>m.account_activated_at).length,tone:"var(--violet)",icon:"user"},
    {label:"À inviter",value:list.filter(m=>m.status==="active"&&!m.profile_id&&!m.account_activated_at).length,tone:"var(--orange)",icon:"send"},
  ];

  return (
    <section className="page">
      <header className="page-header">
        <div><PageIcon href="/members"/><h1>Membres</h1><p>{members?.length || 0} fiches au registre · {(members||[]).filter((m)=>m.status==="active").length} actives</p></div>
        <div className="header-actions">
          <details className="menu-button">
            <summary className="button secondary"><UiIcon name="download"/>Exporter</summary>
            <div>
              <Link href="/members/annuaire"><UiIcon name="document"/>Annuaire imprimable (PDF)</Link>
              <a href="/api/exports/members?format=excel"><UiIcon name="grid"/>Tableur Excel</a>
              <a href="/api/exports/members"><UiIcon name="list"/>Fichier CSV</a>
            </div>
          </details>
          {can(profile?.role,"member_import")&&<Link className="button secondary" href="/members/import">Importer</Link>}
          <Sheet label="Nouveau membre" title="Nouveau membre" description="La fiche est créée immédiatement. Choisis ensuite comment le membre reçoit son accès.">
            <form action={addMember} className="form-stack">
              <label>Nom complet<input name="full_name" required /></label>
              <div className="form-two"><label>N° membre<input name="member_number" placeholder="Attribué automatiquement si vide" /></label><label>Village<select name="village"><option>Darsalama</option><option>Bandrani-Vouani</option></select></label></div>
              <div className="form-two"><label>Filière<input name="program" /></label><label>Niveau<input name="study_level" /></label></div>
              <div className="form-two"><label>Téléphone<input name="phone" type="tel" /></label><label>Email<input name="email" type="email" placeholder="Nécessaire pour l’accès à l’app" /></label></div>
              <div className="form-two"><label>Statut<select name="status" defaultValue="active"><option value="active">Actif</option><option value="pending">En attente</option><option value="inactive">Inactif</option></select></label><label>Date d’adhésion<input name="joined_at" type="date" defaultValue={todayIso()}/></label></div>
              <label>Accès à l’application<select name="access" defaultValue="link"><option value="link">Créer un lien à copier et envoyer moi-même</option><option value="email">Envoyer l’invitation par email</option><option value="none">Plus tard</option></select></label>
              <button className="button primary" type="submit">Ajouter le membre</button>
            </form>
          </Sheet>
        </div>
      </header>

      {params.created==="1"&&<article className="panel"><span className="badge ok">Membre ajouté</span><p>{params.invite==="invited"?"Le registre est à jour et une invitation de connexion a été envoyée par email.":params.invite==="linked"?"Le registre est à jour et le membre est relié à son compte existant.":params.invite==="error"?"Le registre est à jour, mais l’invitation n’a pas pu être envoyée. Utilise « Envoyer l’accès » dans la liste.":"Le registre a été mis à jour immédiatement."}</p></article>}
      {params.created!=="1"&&params.invite==="invited"&&<article className="panel"><span className="badge ok">Invitation envoyée</span><p>Le membre peut maintenant ouvrir l’email AEDBVT et créer son mot de passe.</p></article>}
      {params.created!=="1"&&params.invite==="error"&&<div className="error-box">L’invitation n’a pas pu être envoyée. Vérifie l’adresse email et la configuration email Supabase.</div>}
      {params.error&&<div className="error-box">{params.error}</div>}
      {params.saved==="statut"&&<article className="panel"><span className="badge ok">Statut mis à jour</span></article>}
      {params.saved==="compte"&&<article className="panel"><span className="badge ok">Accès au compte mis à jour</span></article>}
      {params.deleted&&<article className="panel"><span className="badge ok">Membre supprimé</span><p>La fiche de {params.deleted} a été mise dans la corbeille et son compte de connexion désactivé. <a href="/admin/roles#corbeille">Restaurer</a></p></article>}


      <div className="stat-grid mg-stats">{stats.map(stat=><article key={stat.label} style={{"--stat-color":stat.tone} as React.CSSProperties}><span className="icon-tile" style={{"--tile":stat.tone} as React.CSSProperties}><UiIcon name={stat.icon}/></span><strong>{stat.value}</strong><small>{stat.label}</small></article>)}</div>

      <MemberDirectory members={list} avatars={avatars} inviteAction={inviteMember} linkAction={createMemberAccessLink}
        statusAction={setMemberStatus} accessAction={isAdmin?setMemberAccess:undefined} deleteAction={isAdmin?deleteMember:undefined} accountStates={accountStates}/>
    </section>
  );
}

export const metadata = { title: "Membres" };
