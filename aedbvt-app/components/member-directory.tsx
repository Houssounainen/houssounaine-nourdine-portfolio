"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { UiIcon } from "@/components/ui-icon";
import { AccessLinkButton } from "@/components/access-link-button";
import { MemberActionsMenu, MEMBER_STATUS_LABELS } from "@/components/member-actions-menu";

export type MemberDirectoryRow={
  id:string;
  member_number:string|null;
  full_name:string;
  village:string|null;
  program:string|null;
  study_level:string|null;
  phone:string|null;
  email?:string|null;
  profile_id?:string|null;
  invitation_sent_at?:string|null;
  account_activated_at?:string|null;
  status:string;
};

export function MemberDirectory({
  members,
  avatars={},
  inviteAction,
  linkAction,
  statusAction,
  accessAction,
  deleteAction,
  accountStates={},
}:{
  members:MemberDirectoryRow[];
  /** Photo de profil par profile_id (facultatif). */
  avatars?:Record<string,string|null>;
  inviteAction:(formData:FormData)=>Promise<void>;
  linkAction:(memberId:string)=>Promise<{link?:string;error?:string}>;
  statusAction:(formData:FormData)=>Promise<void>;
  /** Réservé à l’administrateur. */
  accessAction?:(formData:FormData)=>Promise<void>;
  /** Réservé à l’administrateur. */
  deleteAction?:(formData:FormData)=>Promise<void>;
  /** Compte de connexion actif ou coupé, par profile_id. */
  accountStates?:Record<string,boolean>;
}){
  const [query,setQuery]=useState("");
  const [village,setVillage]=useState("all");
  const [status,setStatus]=useState("all");

  const villages=useMemo(
    ()=>[...new Set(members.map((member)=>member.village).filter((value):value is string=>Boolean(value)))].sort((a,b)=>a.localeCompare(b,"fr")),
    [members]
  );

  const statuses=useMemo(
    ()=>[...new Set(members.map((member)=>member.status).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"fr")),
    [members]
  );

  const filtered=useMemo(()=>{
    const needle=query.trim().toLocaleLowerCase("fr");
    return members.filter((member)=>{
      if(village!=="all"&&member.village!==village) return false;
      if(status!=="all"&&member.status!==status) return false;
      if(!needle) return true;
      const haystack=[
        member.member_number,
        member.full_name,
        member.village,
        member.program,
        member.study_level,
        member.phone,
        member.email,
      ].filter(Boolean).join(" ").toLocaleLowerCase("fr");
      return haystack.includes(needle);
    });
  },[members,query,village,status]);

  return <article className="panel directory-panel">
    <div className="directory-toolbar">
      <label className="directory-search mg-search">
        <UiIcon name="search"/>
        <span className="sr-only">Rechercher un membre</span>
        <input value={query} onChange={(event)=>setQuery(event.target.value)} placeholder="Nom, numéro, filière, téléphone…"/>
      </label>
      <label><span className="sr-only">Filtrer par village</span><select value={village} onChange={(event)=>setVillage(event.target.value)}><option value="all">Tous les villages</option>{villages.map((value)=><option value={value} key={value}>{value}</option>)}</select></label>
      <label><span className="sr-only">Filtrer par statut</span><select value={status} onChange={(event)=>setStatus(event.target.value)}><option value="all">Tous les statuts</option>{statuses.map((value)=><option value={value} key={value}>{MEMBER_STATUS_LABELS[value]||value}</option>)}</select></label>
      <span className="directory-count">{filtered.length} / {members.length}</span>
    </div>
    <div className="table-wrap">
      <table><thead><tr><th>Membre</th><th>N°</th><th>Village</th><th>Études</th><th>Contact</th><th>Compte</th><th>Statut</th><th>Accès</th><th><span className="sr-only">Actions</span></th></tr></thead>
      <tbody>{filtered.map((member)=>{
        const accountOff=member.profile_id?accountStates[member.profile_id]===false:false;
        const onboarding=accountOff?"Désactivé":member.account_activated_at?"Activé":member.profile_id?"Invité":"À inviter";
        const canInvite=member.status==="active"&&Boolean(member.email)&&!member.account_activated_at;
        return <tr key={member.id}>
          <td><span className="mg-person"><Avatar name={member.full_name} url={member.profile_id?avatars[member.profile_id]:null} size={36}/><span><Link className="mg-person-link" href={"/members/"+member.id}><b>{member.full_name||"Sans nom"}</b></Link>{member.email&&<small className="member-email">{member.email}</small>}</span></span></td>
          <td data-col="N°"><span className="mg-mono">{member.member_number||"—"}</span></td>
          <td data-col="Village">{member.village||"—"}</td>
          <td data-col="Études">{[member.program,member.study_level].filter(Boolean).join(" · ")||"—"}</td>
          <td data-col="Contact">{member.phone||"—"}</td>
          <td data-col="Compte"><span className={"badge onboarding-"+(accountOff?"pending":member.account_activated_at?"active":member.profile_id?"invited":"pending")}>{onboarding}</span></td>
          <td data-col="Statut"><span className={"badge mg-status mg-status-"+member.status+(member.status==="active"?" ok":"")}>{MEMBER_STATUS_LABELS[member.status]||member.status}</span></td>
          <td data-col="Accès">
            {canInvite?<div className="mg-access-actions">
              <AccessLinkButton memberId={member.id} action={linkAction} label={member.profile_id?"Nouveau lien":"Copier le lien"} compact/>
              <form action={inviteAction}>
                <input type="hidden" name="member_id" value={member.id}/>
                <button className="button ghost-link" type="submit" title="Envoyer l’invitation par email"><UiIcon name="send"/>{member.profile_id?"Renvoyer":"Par"} email</button>
              </form>
            </div>:member.account_activated_at?<small className="muted">Compte actif</small>:<Link className="mg-access-fix" href={"/members/"+member.id}>{member.email?"Activer le membre →":"Ajouter un email →"}</Link>}
          </td>
          <td className="mg-row-actions">
            <MemberActionsMenu member={member} returnTo="/members" accountActive={member.profile_id?accountStates[member.profile_id]??null:null}
              actions={{statusAction,accessAction,deleteAction,inviteAction,linkAction}}/>
          </td>
        </tr>;
      })}</tbody></table>
      {!filtered.length&&<div className="directory-empty mg-empty"><p>Aucun membre ne correspond à ces critères.</p></div>}
    </div>
  </article>;
}
