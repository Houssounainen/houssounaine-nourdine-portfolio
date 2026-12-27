"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { provisionMemberAccount } from "@/lib/member-onboarding";
import { todayIso } from "@/lib/format";

const villages=["Darsalama","Bandrani-Vouani"];
const statuses=["pending","active","inactive"];

function fail(message:string):never{
  redirect("/members?error="+encodeURIComponent(message));
}

export async function addMember(formData: FormData) {
  const {allowed,supabase,user}=await getAccessContext("members_manage");
  if(!allowed||!user) fail("Accès administrateur requis.");

  const full_name=String(formData.get("full_name")||"").trim();
  const village=String(formData.get("village")||"").trim();
  const email=String(formData.get("email")||"").trim().toLowerCase();
  const status=String(formData.get("status")||"active");
  const joined_at=String(formData.get("joined_at")||"").trim()||todayIso();
  const member_number=String(formData.get("member_number")||"").trim()||null;

  if(!full_name) fail("Le nom complet est obligatoire.");
  if(!villages.includes(village)) fail("Village invalide.");
  if(!statuses.includes(status)) fail("Statut invalide.");
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("Adresse email invalide.");

  const {data:member,error}=await supabase.from("members").insert({
    full_name,
    member_number,
    village,
    program:String(formData.get("program")||"").trim()||null,
    study_level:String(formData.get("study_level")||"").trim()||null,
    phone:String(formData.get("phone")||"").trim()||null,
    email:email||null,
    status,
    joined_at,
    created_by:user.id,
  }).select("id,full_name,email,status").single();

  if(error||!member){
    if(error?.code==="23505") fail("Ce numéro de membre est déjà utilisé.");
    fail("L’ajout du membre a échoué. Vérifie les informations puis réessaie.");
  }

  const access=String(formData.get("access")||"link");
  let invite="skipped";
  if(access==="link"){
    revalidatePath("/members");
    revalidatePath("/dashboard");
    redirect("/members/"+member.id+"?saved=nouveau");
  }
  if(access==="email"&&member.status==="active"&&member.email){
    const result=await provisionMemberAccount({
      memberId:member.id,
      email:member.email,
      fullName:member.full_name,
    });
    invite=result.ok?result.state:"error";
  }

  revalidatePath("/members");
  revalidatePath("/dashboard");
  redirect("/members?created=1&invite="+encodeURIComponent(invite));
}

export async function inviteMember(formData:FormData){
  const {allowed,supabase}=await getAccessContext("members_manage");
  if(!allowed) fail("Accès administrateur requis.");

  const memberId=String(formData.get("member_id")||"");
  if(!memberId) fail("Membre introuvable.");

  const {data:member}=await supabase
    .from("members")
    .select("id,full_name,email,status")
    .eq("id",memberId)
    .maybeSingle();

  if(!member) fail("Membre introuvable.");
  if(member.status!=="active") fail("Le membre doit être actif avant de recevoir un accès.");
  if(!member.email) fail("Ajoute une adresse email avant d’envoyer l’invitation.");

  const result=await provisionMemberAccount({
    memberId:member.id,
    email:member.email,
    fullName:member.full_name,
  },{resend:true});

  revalidatePath("/members");
  const back=String(formData.get("return_to")||"");
  const target=back.startsWith("/members/")&&!back.includes("?")?back:"/members";
  redirect(target+"?invite="+encodeURIComponent(result.ok?result.state:"error"));
}

/** Crée un lien d’accès à usage unique, sans envoyer d’email, que l’administration transmet elle-même au membre. */
export async function createMemberAccessLink(memberId:string):Promise<{link?:string;error?:string}>{
  const {allowed,supabase}=await getAccessContext("members_manage");
  if(!allowed) return {error:"Accès administrateur requis."};
  const {data:member}=await supabase.from("members").select("id,full_name,email,status").eq("id",memberId).maybeSingle();
  if(!member) return {error:"Membre introuvable."};
  if(member.status!=="active") return {error:"Passe d’abord le membre en statut « Actif »."};
  if(!member.email) return {error:"Ajoute une adresse email sur la fiche : elle sert d’identifiant de connexion."};
  const result=await provisionMemberAccount({memberId:member.id,email:member.email,fullName:member.full_name},{deliver:"link"});
  revalidatePath("/members");
  if(!result.ok||!result.link){
    if(result.state==="config") return {error:"La création de lien n’est pas disponible sur cette version : la clé serveur Supabase n’y est pas configurée."};
    if(result.state==="linked") return {error:"Ce membre a déjà créé son mot de passe : il peut se connecter directement."};
    return {error:result.error||"Le lien n’a pas pu être créé."};
  }
  return {link:result.link};
}
