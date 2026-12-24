"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAccessContext } from "@/lib/server-access";
import type { AppRole } from "@/lib/access";
import { failBack, FEEDBACK, must } from "@/lib/action-feedback";

const allowedRoles:AppRole[]=["admin","bureau","tresorier","secretaire","membre"];

async function requireAdmin(){
  const context=await getAccessContext("admin_manage");
  return {
    allowed:context.allowed,
    admin:context.allowed?createAdminClient():null,
    user:context.user,
  };
}

async function sendInvitation({
  email,
  fullName,
  role,
  memberId,
}:{email:string;fullName:string;role:AppRole;memberId?:string|null}){
  const {allowed,admin}=await requireAdmin();
  if(!allowed||!admin||!email||!fullName||!allowedRoles.includes(role)) return false;

  const appUrl=(process.env.NEXT_PUBLIC_APP_URL||"").replace(/\/$/,"");
  if(!appUrl) return false;

  const {data,error}=await admin.auth.admin.inviteUserByEmail(email,{
    data:{full_name:fullName},
    redirectTo:appUrl+"/auth/complete?next="+encodeURIComponent("/update-password?mode=invite"),
  });
  if(error||!data.user) return false;

  // Le compte créé par l’invitation commence inactif (règle de la base) : sans cette mise à jour,
  // la personne recevrait le courriel mais n’aurait accès à rien.
  const {error:profileError}=await admin.from("profiles").upsert({
    id:data.user.id,
    full_name:fullName,
    role,
    active:true,
  });
  if(profileError){ console.error("[invitation] profil non activé",profileError.code); return false; }

  if(memberId){
    const {error:memberError}=await admin.from("members").update({
      profile_id:data.user.id,
      email,
      invitation_sent_at:new Date().toISOString(),
    }).eq("id",memberId);
    if(memberError){ console.error("[invitation] fiche non reliée",memberError.code); return false; }
  }

  return true;
}

export async function inviteUser(formData: FormData) {
  const email=String(formData.get("email")||"").trim().toLowerCase();
  const fullName=String(formData.get("full_name")||"").trim();
  const role=String(formData.get("role")||"membre") as AppRole;
  const memberId=String(formData.get("member_id")||"")||null;

  const sent=await sendInvitation({email,fullName,role,memberId});
  if(!sent) return failBack("L’invitation n’a pas abouti. Vérifiez l’adresse e-mail, puis réessayez ; si la personne a reçu le courriel, renvoyez simplement l’invitation.");

  revalidatePath("/admin");
  revalidatePath("/members");
}

export async function inviteMemberAccount(formData:FormData){
  const {allowed,admin}=await requireAdmin();
  if(!allowed||!admin) return failBack(FEEDBACK.denied);

  const memberId=String(formData.get("member_id")||"");
  if(!memberId) return failBack(FEEDBACK.missing);

  const {data:member}=await admin.from("members")
    .select("id,full_name,email,profile_id")
    .eq("id",memberId)
    .maybeSingle();

  if(!member||member.profile_id||!member.email) return failBack("Ce membre a déjà un compte, ou sa fiche n’a pas d’adresse e-mail.");

  const sent=await sendInvitation({
    email:String(member.email).trim().toLowerCase(),
    fullName:member.full_name,
    role:"membre",
    memberId:member.id,
  });

  if(!sent) return failBack("L’invitation n’a pas abouti. Vérifiez l’adresse e-mail, puis réessayez ; si la personne a reçu le courriel, renvoyez simplement l’invitation.");
  revalidatePath("/admin");
  revalidatePath("/members");
}

export async function updateUserAccess(formData: FormData) {
  const { allowed, admin, user } = await requireAdmin();
  if (!allowed || !admin || !user) return failBack(FEEDBACK.denied);

  const profileId = String(formData.get("profile_id") || "");
  const role = String(formData.get("role") || "membre") as AppRole;
  const active = String(formData.get("active") || "true") === "true";
  if (!profileId || !allowedRoles.includes(role)) return failBack(FEEDBACK.missing);
  if (profileId === user.id && (!active || role !== "admin")) return failBack("Vous ne pouvez pas retirer vos propres droits d’administrateur.");

  await must(admin.from("profiles").update({ role, active, updated_at: new Date().toISOString() }).eq("id", profileId));
  revalidatePath("/admin");
}
