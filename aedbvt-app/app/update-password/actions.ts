"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isPasswordBreached } from "@/lib/password-breach";

export async function updatePassword(formData:FormData){
  const password=String(formData.get("password")||"");
  const confirm=String(formData.get("confirm_password")||"");

  if(password.length<10) redirect("/update-password?error=length");
  if(password!==confirm) redirect("/update-password?error=match");
  if(await isPasswordBreached(password)) redirect("/update-password?error=breached");

  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/forgot-password?error=link");

  const {error}=await supabase.auth.updateUser({password});
  if(error) redirect("/update-password?error=update");

  await supabase.rpc("mark_my_account_activated"); // au mieux : ne bloque pas l’action principale
  await supabase.auth.signOut();
  redirect("/login?password=updated");
}
