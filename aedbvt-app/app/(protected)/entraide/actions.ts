"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS = ["tutorat", "logement", "stage", "emploi", "objet", "autre"];

function back(message: string, error = false): never {
  revalidatePath("/entraide");
  revalidatePath("/dashboard");
  redirect(`/entraide?${error ? "erreur" : "ok"}=${encodeURIComponent(message)}`);
}

export async function createAidPost(formData: FormData) {
  const { allowed, supabase, user } = await getAccessContext();
  if (!allowed || !user) return;
  const kind = String(formData.get("kind") || "");
  const intent = String(formData.get("intent") || "");
  const title = String(formData.get("title") || "").trim().slice(0, 120);
  if (!KINDS.includes(kind) || !["offre", "demande"].includes(intent) || title.length < 3) back("Choisissez un type et donnez un titre.", true);
  const days = Math.min(120, Math.max(7, Number(formData.get("days") || 60)));
  const { error } = await supabase.from("mutual_aid_posts").insert({
    author_id: user.id, kind, intent, title,
    body: String(formData.get("body") || "").trim().slice(0, 2000) || null,
    location: String(formData.get("location") || "").trim().slice(0, 120) || null,
    expires_at: new Date(Date.now() + days * 864e5).toISOString(),
  });
  if (error) back("L’annonce n’a pas pu être publiée.", true);
  back("Annonce publiée");
}

export async function setAidStatus(formData: FormData) {
  const { allowed, supabase } = await getAccessContext();
  if (!allowed) return;
  const id = String(formData.get("id") || "");
  const status = String(formData.get("status") || "");
  if (!UUID.test(id) || !["ouvert", "pourvu"].includes(status)) return;
  await supabase.from("mutual_aid_posts").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
  back(status === "pourvu" ? "Marquée comme trouvée" : "Annonce rouverte");
}

export async function removeAidPost(formData: FormData) {
  const { allowed, supabase } = await getAccessContext();
  if (!allowed) return;
  const id = String(formData.get("id") || "");
  if (!UUID.test(id)) return;
  await supabase.from("mutual_aid_posts").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  back("Annonce retirée");
}
