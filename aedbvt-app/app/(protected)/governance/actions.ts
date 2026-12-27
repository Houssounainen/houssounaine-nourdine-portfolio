"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isStaff } from "@/lib/auth";
import { failBack, FEEDBACK, must } from "@/lib/action-feedback";

function toIso(value:string){
  if(!value) return null;
  return new Date(value + (value.length===16?":00+03:00":"+03:00")).toISOString();
}

async function ctx(){
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) return {supabase,user:null,role:null,member:null};
  const [{data:profile},{data:member}]=await Promise.all([
    supabase.from("profiles").select("role").eq("id",user.id).single(),
    supabase.from("members").select("id").eq("profile_id",user.id).eq("status","active").maybeSingle(),
  ]);
  return {supabase,user,role:profile?.role||null,member};
}

export async function createAssembly(formData:FormData){
  const {supabase,user,role}=await ctx();
  if(!user||!isStaff(role)) return failBack(FEEDBACK.denied);
  const title=String(formData.get("title")||"").trim();
  const starts=String(formData.get("starts_at")||"");
  if(!title||!starts) return failBack(FEEDBACK.missing);
  const agenda=String(formData.get("agenda")||"").split("\n").map(x=>x.trim()).filter(Boolean);
  const {data}=await must(supabase.from("assemblies").insert({
    title,
    assembly_type:String(formData.get("assembly_type")||"ordinary"),
    starts_at:toIso(starts),
    location:String(formData.get("location")||"").trim()||null,
    mode:String(formData.get("mode")||"Présentiel"),
    quorum_percent:Number(formData.get("quorum_percent")||50),
    agenda,
    notice:String(formData.get("notice")||"").trim()||null,
    status:"draft",
    created_by:user.id,
  }).select("id").single());
  if(data?.id) redirect("/governance/assemblies/"+data.id);
}

export async function setAssemblyStatus(formData:FormData){
  const {supabase,role}=await ctx();
  if(!isStaff(role)) return failBack(FEEDBACK.denied);
  const id=String(formData.get("assembly_id")||"");
  const status=String(formData.get("status")||"");
  if(!id||!["draft","published","open","closed","archived"].includes(status)) return failBack(FEEDBACK.missing);
  const patch:any={status,updated_at:new Date().toISOString()};
  if(status==="published") patch.published_at=new Date().toISOString();
  if(status==="closed") patch.closed_at=new Date().toISOString();
  await must(supabase.from("assemblies").update(patch).eq("id",id));
  revalidatePath("/governance");
  revalidatePath("/governance/assemblies/"+id);
}

export async function saveAssemblyMinutes(formData:FormData){
  const {supabase,role}=await ctx();
  if(!isStaff(role)) return failBack(FEEDBACK.denied);
  const id=String(formData.get("assembly_id")||"");
  if(!id) return failBack(FEEDBACK.missing);
  await must(supabase.from("assemblies").update({
    minutes:String(formData.get("minutes")||"").trim()||null,
    minutes_published:formData.get("minutes_published")==="on",
    updated_at:new Date().toISOString(),
  }).eq("id",id));
  revalidatePath("/governance/assemblies/"+id);
}

export async function toggleAssemblyRsvp(formData:FormData){
  const {supabase,user}=await ctx();
  if (!user) return failBack(FEEDBACK.signedOut);
  const id=String(formData.get("assembly_id")||"");
  const status=String(formData.get("status")||"attending");
  if(!id||!["attending","not_attending"].includes(status)) return failBack(FEEDBACK.missing);
  await must(supabase.from("assembly_rsvps").upsert({
    assembly_id:id,user_id:user.id,status,updated_at:new Date().toISOString()
  },{onConflict:"assembly_id,user_id"}));
  revalidatePath("/governance/assemblies/"+id);
}

export async function createProxy(formData:FormData){
  const {supabase,member}=await ctx();
  if(!member) return failBack("Cette action est réservée aux membres actifs de l’association.");
  const assemblyId=String(formData.get("assembly_id")||"");
  const holderId=String(formData.get("holder_member_id")||"");
  if(holderId&&holderId===member.id) return failBack("Vous ne pouvez pas vous donner procuration à vous-même.");
  if(!assemblyId||!holderId) return failBack(FEEDBACK.missing);
  await must(supabase.rpc("set_my_proxy",{p_assembly_id:assemblyId,p_holder_member_id:holderId}));
  revalidatePath("/governance/assemblies/"+assemblyId);
}

export async function respondProxy(formData:FormData){
  const {supabase}=await ctx();
  const proxyId=String(formData.get("proxy_id")||"");
  const status=String(formData.get("status")||"");
  const assemblyId=String(formData.get("assembly_id")||"");
  if(!proxyId||!["accepted","rejected"].includes(status)) return failBack(FEEDBACK.missing);
  await must(supabase.rpc("respond_to_proxy",{p_proxy_id:proxyId,p_status:status}));
  revalidatePath("/governance/assemblies/"+assemblyId);
}

export async function revokeProxy(formData:FormData){
  const {supabase}=await ctx();
  const proxyId=String(formData.get("proxy_id")||"");
  const assemblyId=String(formData.get("assembly_id")||"");
  if(!proxyId) return failBack(FEEDBACK.missing);
  await must(supabase.rpc("revoke_my_proxy",{p_proxy_id:proxyId}));
  revalidatePath("/governance/assemblies/"+assemblyId);
}

export async function markAttendance(formData:FormData){
  const {supabase,user,role}=await ctx();
  if(!user||!isStaff(role)) return failBack(FEEDBACK.denied);
  const assemblyId=String(formData.get("assembly_id")||"");
  const memberId=String(formData.get("member_id")||"");
  const present=String(formData.get("present")||"true")==="true";
  if(!assemblyId||!memberId) return failBack(FEEDBACK.missing);
  await must(supabase.from("assembly_attendance").upsert({
    assembly_id:assemblyId,member_id:memberId,present,
    checked_in_at:new Date().toISOString(),checked_in_by:user.id
  },{onConflict:"assembly_id,member_id"}));
  revalidatePath("/governance/assemblies/"+assemblyId);
}

export async function createMotion(formData:FormData){
  const {supabase,user,role}=await ctx();
  if(!user||!isStaff(role)) return failBack(FEEDBACK.denied);
  const assemblyId=String(formData.get("assembly_id")||"");
  const title=String(formData.get("title")||"").trim();
  if(!assemblyId||!title) return failBack(FEEDBACK.missing);
  await must(supabase.from("motions").insert({
    assembly_id:assemblyId,
    title,
    body:String(formData.get("body")||"").trim()||null,
    vote_method:String(formData.get("vote_method")||"secret"),
    majority_rule:String(formData.get("majority_rule")||"simple"),
    status:"draft",
    created_by:user.id,
  }));
  revalidatePath("/governance/assemblies/"+assemblyId);
}

export async function setMotionStatus(formData:FormData){
  const {supabase,role}=await ctx();
  if(!isStaff(role)) return failBack(FEEDBACK.denied);
  const motionId=String(formData.get("motion_id")||"");
  const assemblyId=String(formData.get("assembly_id")||"");
  const status=String(formData.get("status")||"");
  if(!motionId||!["draft","open","closed","cancelled"].includes(status)) return failBack(FEEDBACK.missing);
  const patch:any={status};
  if(status==="open") patch.opens_at=new Date().toISOString();
  if(status==="closed") patch.closes_at=new Date().toISOString();
  await must(supabase.from("motions").update(patch).eq("id",motionId));
  revalidatePath("/governance/assemblies/"+assemblyId);
}

export async function castMotionVote(formData:FormData){
  const {supabase}=await ctx();
  const motionId=String(formData.get("motion_id")||"");
  const choice=String(formData.get("choice")||"");
  const assemblyId=String(formData.get("assembly_id")||"");
  const back="/governance/assemblies/"+encodeURIComponent(assemblyId);
  if(!motionId||!["yes","no","abstain"].includes(choice)) redirect(back+"?vote=invalide");
  const {error}=await supabase.rpc("cast_motion_vote",{p_motion_id:motionId,p_choice:choice});
  revalidatePath("/governance/assemblies/"+assemblyId);
  redirect(back+"?vote="+(error?voteErrorCode(error.message):"ok"));
}

/** Traduit le refus de la base en un code court affiché au membre. */
function voteErrorCode(message?:string){
  const text=(message||"").toLowerCase();
  if(text.includes("déjà")||text.includes("duplicate")||text.includes("unique")) return "deja";
  if(text.includes("ouvert")||text.includes("terminé")||text.includes("commencé")||text.includes("clos")) return "ferme";
  if(text.includes("adhésion")||text.includes("membre")) return "droit";
  return "erreur";
}

export async function createElection(formData:FormData){
  const {supabase,user,role}=await ctx();
  if(!user||!isStaff(role)) return failBack(FEEDBACK.denied);
  const title=String(formData.get("title")||"").trim();
  const starts=String(formData.get("starts_at")||"");
  const ends=String(formData.get("ends_at")||"");
  if(!title||!starts||!ends) return failBack(FEEDBACK.missing);
  const {data}=await must(supabase.from("elections").insert({
    title,
    description:String(formData.get("description")||"").trim()||null,
    starts_at:toIso(starts),
    ends_at:toIso(ends),
    rules:String(formData.get("rules")||"").trim()||null,
    status:"draft",
    created_by:user.id,
  }).select("id").single());
  if(data?.id) redirect("/governance/elections/"+data.id);
}

export async function addElectionPosition(formData:FormData){
  const {supabase,role}=await ctx();
  if(!isStaff(role)) return failBack(FEEDBACK.denied);
  const electionId=String(formData.get("election_id")||"");
  const title=String(formData.get("title")||"").trim();
  if(!electionId||!title) return failBack(FEEDBACK.missing);
  const {count}=await supabase.from("election_positions").select("*",{count:"exact",head:true}).eq("election_id",electionId);
  await must(supabase.from("election_positions").insert({election_id:electionId,title,seats:1,sort_order:(count||0)+1}));
  revalidatePath("/governance/elections/"+electionId);
}

export async function nominateSelf(formData:FormData){
  const {supabase,member}=await ctx();
  if(!member) return failBack("Cette action est réservée aux membres actifs de l’association.");
  const positionId=String(formData.get("position_id")||"");
  const electionId=String(formData.get("election_id")||"");
  if(!positionId) return failBack(FEEDBACK.missing);
  await must(supabase.from("election_candidates").insert({
    position_id:positionId,
    member_id:member.id,
    statement:String(formData.get("statement")||"").trim()||null,
    status:"pending",
  }));
  revalidatePath("/governance/elections/"+electionId);
}

export async function reviewCandidate(formData:FormData){
  const {supabase,role}=await ctx();
  if(!isStaff(role)) return failBack(FEEDBACK.denied);
  const candidateId=String(formData.get("candidate_id")||"");
  const electionId=String(formData.get("election_id")||"");
  const status=String(formData.get("status")||"");
  if(!candidateId||!["approved","rejected","withdrawn"].includes(status)) return failBack(FEEDBACK.missing);
  await must(supabase.from("election_candidates").update({status}).eq("id",candidateId));
  revalidatePath("/governance/elections/"+electionId);
}

export async function withdrawCandidacy(formData:FormData){
  const {supabase}=await ctx();
  const candidateId=String(formData.get("candidate_id")||"");
  const electionId=String(formData.get("election_id")||"");
  if(!candidateId) return failBack(FEEDBACK.missing);
  await must(supabase.from("election_candidates").update({status:"withdrawn"}).eq("id",candidateId));
  revalidatePath("/governance/elections/"+electionId);
}

export async function setElectionStatus(formData:FormData){
  const {supabase,role}=await ctx();
  if(!isStaff(role)) return failBack(FEEDBACK.denied);
  const id=String(formData.get("election_id")||"");
  const status=String(formData.get("status")||"");
  if(!id||!["draft","published","open","closed","cancelled"].includes(status)) return failBack(FEEDBACK.missing);
  const patch:any={status};
  if(status==="published") patch.published_at=new Date().toISOString();
  await must(supabase.from("elections").update(patch).eq("id",id));
  revalidatePath("/governance");
  revalidatePath("/governance/elections/"+id);
}

export async function castElectionVote(formData:FormData){
  const {supabase}=await ctx();
  const positionId=String(formData.get("position_id")||"");
  const candidateId=String(formData.get("candidate_id")||"");
  const electionId=String(formData.get("election_id")||"");
  const back="/governance/elections/"+encodeURIComponent(electionId);
  if(!positionId||!candidateId) redirect(back+"?vote=invalide");
  const {error}=await supabase.rpc("cast_election_vote",{p_position_id:positionId,p_candidate_id:candidateId});
  revalidatePath("/governance/elections/"+electionId);
  redirect(back+"?vote="+(error?voteErrorCode(error.message):"ok"));
}
