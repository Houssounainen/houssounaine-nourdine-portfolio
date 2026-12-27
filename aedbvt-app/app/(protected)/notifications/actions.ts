"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { failBack, FEEDBACK, must } from "@/lib/action-feedback";

export async function updateNotificationPreferences(formData:FormData){
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if (!user) return failBack(FEEDBACK.signedOut);

  const base={
    profile_id:user.id,
    announcements:formData.get("announcements")==="on",
    agenda:formData.get("agenda")==="on",
    operations:formData.get("operations")==="on",
    administration:formData.get("administration")==="on",
    cases:formData.get("cases")==="on",
    updated_at:new Date().toISOString(),
  };
  const {error}=await supabase.from("notification_preferences").upsert({
    ...base,
    messages:formData.get("messages")==="on",
    community:formData.get("community")==="on",
    email:formData.get("email")==="on",
  },{onConflict:"profile_id"});
  // Tant que la migration 029 n’est pas appliquée, on enregistre les anciennes préférences seules.
  if(error&&["PGRST204","42703"].includes(error.code||"")){
    await must(supabase.from("notification_preferences").upsert(base,{onConflict:"profile_id"}));
  }

  revalidatePath("/notifications");
}

export async function markNotificationRead(formData:FormData){
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if (!user) return failBack(FEEDBACK.signedOut);
  const id=String(formData.get("notification_id")||"");
  if(!id) return failBack(FEEDBACK.missing);
  await must(supabase.rpc("mark_internal_notification_read",{p_notification_id:id}));
  revalidatePath("/notifications");
  revalidatePath("/dashboard");
}

export async function markAllNotificationsRead(){
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) return;
  await supabase.rpc("mark_all_internal_notifications_read"); // au mieux : ne bloque pas l’action principale
  revalidatePath("/notifications");
  revalidatePath("/dashboard");
}
