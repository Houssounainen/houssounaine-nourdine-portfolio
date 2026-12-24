"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { failBack, FEEDBACK } from "@/lib/action-feedback";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS = ["tutorat", "logement", "stage", "emploi", "objet", "autre"];

function back(message: string, error = false): never {
  revalidatePath("/entraide");
  revalidatePath("/dashboard");
  redirect(`/entraide?${error ? "erreur" : "ok"}=${encodeURIComponent(message)}`);
}

export async function createAidPost(formData: FormData) {
  const { allowed, supabase, user } = await getAccessContext();
  if (!allowed || !user) return failBack(FEEDBACK.denied);
  const kind = String(formData.get("kind") || "");
  const intent = String(formData.get("intent") || "");
  const title = String(formData.get("title") || "").trim().slice(0, 120);
  if (!KINDS.includes(kind) || !["offre", "demande"].includes(intent) || title.length < 3) back("Choisissez un type et donnez un titre.", true);
  const days = Math.min(120, Math.max(7, Number(formData.get("days") || 60) || 60));
  // Garde-fou anti-spam : 5 annonces ouvertes par membre.
  const { count } = await supabase.from("mutual_aid_posts").select("id", { count: "exact", head: true })
    .eq("author_id", user.id).eq("status", "ouvert").is("deleted_at", null).gt("expires_at", new Date().toISOString());
  if ((count || 0) >= 5) back("Vous avez déjà 5 annonces ouvertes. Marquez-en une comme trouvée avant d’en publier une autre.", true);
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
  if (!allowed) return failBack(FEEDBACK.denied);
  const id = String(formData.get("id") || "");
  const status = String(formData.get("status") || "");
  if (!UUID.test(id) || !["ouvert", "pourvu"].includes(status)) return failBack(FEEDBACK.missing);
  const now = new Date();
  const patch: Record<string, string> = { status, updated_at: now.toISOString() };
  // Rouvrir une annonce expirée la rend de nouveau visible 60 jours.
  if (status === "ouvert") {
    const { data: post } = await supabase.from("mutual_aid_posts").select("expires_at").eq("id", id).maybeSingle();
    if (post?.expires_at && new Date(post.expires_at).getTime() <= now.getTime()) patch.expires_at = new Date(now.getTime() + 60 * 864e5).toISOString();
  }
  const { error } = await supabase.from("mutual_aid_posts").update(patch).eq("id", id);
  if (error) back("L’annonce n’a pas pu être modifiée.", true);
  back(status === "pourvu" ? "Marquée comme trouvée" : patch.expires_at ? "Annonce rouverte pour 60 jours" : "Annonce rouverte");
}

export async function removeAidPost(formData: FormData) {
  const { allowed, supabase } = await getAccessContext();
  if (!allowed) return failBack(FEEDBACK.denied);
  const id = String(formData.get("id") || "");
  if (!UUID.test(id)) return failBack(FEEDBACK.missing);
  const { error } = await supabase.from("mutual_aid_posts").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  if (error) back("L’annonce n’a pas pu être retirée.", true);
  back("Annonce retirée");
}
