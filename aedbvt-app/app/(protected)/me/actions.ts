"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { failBack, FEEDBACK } from "@/lib/action-feedback";

export async function updateMyProfile(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return failBack(FEEDBACK.signedOut);

  const { error } = await supabase.rpc("update_my_member_profile", {
    p_phone: String(formData.get("phone") || "").trim().slice(0, 40),
    p_program: String(formData.get("program") || "").trim().slice(0, 120),
    p_study_level: String(formData.get("study_level") || "").trim().slice(0, 60),
  });

  revalidatePath("/me");
  redirect(error ? `/me?erreur=${encodeURIComponent("Vos coordonnées n’ont pas pu être enregistrées. Réessayez dans un instant.")}` : "/me?ok=Coordonn%C3%A9es%20enregistr%C3%A9es");
}

export async function createMyRequest(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return failBack(FEEDBACK.signedOut);

  const { data: member } = await supabase.from("members").select("id").eq("profile_id", user.id).maybeSingle();
  if (!member) redirect(`/me?erreur=${encodeURIComponent("Votre compte n’est pas encore relié à une fiche de membre. Le Bureau doit d’abord compléter votre adhésion.")}`);

  const subject = String(formData.get("subject") || "").trim().slice(0, 160);
  if (!subject) redirect(`/me?erreur=${encodeURIComponent("Indiquez l’objet de votre demande.")}`);

  const { error } = await supabase.from("member_service_requests").insert({
    member_id: member.id,
    request_type: String(formData.get("request_type") || "autre"),
    subject,
    details: String(formData.get("details") || "").trim().slice(0, 3000),
  });

  revalidatePath("/me");
  redirect(error ? `/me?erreur=${encodeURIComponent("La demande n’a pas pu être envoyée. Réessayez dans un instant.")}` : "/me?ok=Demande%20envoy%C3%A9e%20au%20Bureau");
}

export async function updateMyBio(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return failBack(FEEDBACK.signedOut);
  const bio = String(formData.get("bio") || "").trim().slice(0, 280);
  // p_url = null : la photo actuelle est conservée (coalesce côté base), seule la bio change.
  const { error } = await supabase.rpc("set_my_avatar", { p_url: null, p_bio: bio });
  revalidatePath("/me");
  revalidatePath(`/people/${user.id}`);
  redirect(error ? `/me?erreur=${encodeURIComponent("La bio n’a pas pu être enregistrée. Réessayez dans un instant.")}#profil` : "/me?ok=Bio%20enregistr%C3%A9e#profil");
}

export async function updateMyBirthday(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return failBack(FEEDBACK.signedOut);
  const raw = String(formData.get("birth_date") || "").trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
  const { error } = await supabase.rpc("set_my_birthday", { p_birth_date: date, p_visible: formData.get("birthday_visible") === "on" });
  revalidatePath("/me");
  revalidatePath("/dashboard");
  redirect(error ? `/me?erreur=${encodeURIComponent("La date d’anniversaire n’a pas pu être enregistrée. Vérifiez la date et réessayez.")}#anniversaire` : "/me?ok=Anniversaire%20enregistr%C3%A9#anniversaire");
}
