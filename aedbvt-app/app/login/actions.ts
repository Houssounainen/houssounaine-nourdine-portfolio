"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** Retour après connexion : uniquement un chemin interne de l’application (jamais un autre site). */
function safeNext(value: FormDataEntryValue | null) {
  const next = String(value || "");
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\") || next.length > 300) return "/dashboard";
  if (/^\/(login|auth|access-denied)(\/|\?|$)/.test(next)) return "/dashboard";
  return next;
}

export async function login(formData: FormData) {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  if(!process.env.NEXT_PUBLIC_SUPABASE_URL||!process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY){
    redirect("/login?error=config");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if(error?.code==="email_not_confirmed") redirect("/login?error=pending");
  if (error||!data.user) redirect("/login?error=identifiants");

  const {data:profile}=await supabase
    .from("profiles")
    .select("active")
    .eq("id",data.user.id)
    .maybeSingle();

  if(profile?.active===false){
    await supabase.auth.signOut();
    redirect("/login?error=inactif");
  }

  await supabase.rpc("mark_my_account_activated");
  redirect(safeNext(formData.get("next")));
}
