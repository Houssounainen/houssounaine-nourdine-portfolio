"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { can, type AppRole } from "@/lib/access";

const VILLAGES = ["Darsalama", "Bandrani-Vouani"];
const STATUSES = ["pending", "active", "inactive"];
const ROLES: AppRole[] = ["admin", "bureau", "tresorier", "secretaire", "membre"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function back(memberId: string, query: string): never {
  redirect(`/members/${memberId}?${query}`);
}

function text(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim();
}

/** Mise à jour des informations de la fiche par le Bureau. */
export async function updateMember(formData: FormData) {
  const memberId = text(formData, "member_id");
  if (!UUID.test(memberId)) redirect("/members?error=" + encodeURIComponent("Membre introuvable."));
  const { allowed, supabase } = await getAccessContext("members_manage");
  if (!allowed) back(memberId, "error=" + encodeURIComponent("Accès réservé au Bureau."));

  const full_name = text(formData, "full_name");
  const village = text(formData, "village");
  const status = text(formData, "status");
  const email = text(formData, "email").toLowerCase();
  const joined_at = text(formData, "joined_at");
  const member_number = text(formData, "member_number");

  if (!full_name) back(memberId, "error=" + encodeURIComponent("Le nom complet est obligatoire."));
  if (!VILLAGES.includes(village)) back(memberId, "error=" + encodeURIComponent("Village invalide."));
  if (!STATUSES.includes(status)) back(memberId, "error=" + encodeURIComponent("Statut invalide."));
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) back(memberId, "error=" + encodeURIComponent("Adresse email invalide."));
  if (joined_at && !/^\d{4}-\d{2}-\d{2}$/.test(joined_at)) back(memberId, "error=" + encodeURIComponent("Date d’adhésion invalide."));

  const { error } = await supabase.from("members").update({
    full_name,
    village,
    status,
    email: email || null,
    phone: text(formData, "phone") || null,
    program: text(formData, "program") || null,
    study_level: text(formData, "study_level") || null,
    ...(joined_at ? { joined_at } : {}),
    ...(member_number ? { member_number } : {}),
  }).eq("id", memberId);

  if (error) back(memberId, "error=" + encodeURIComponent(error.code === "23505" ? "Ce numéro de membre est déjà utilisé." : "La mise à jour a échoué. Vérifie les informations puis réessaie."));

  revalidatePath("/members");
  revalidatePath(`/members/${memberId}`);
  back(memberId, "saved=fiche");
}

/** Rôle et activation du compte de connexion : réservé à l’administrateur. */
export async function updateMemberAccount(formData: FormData) {
  const memberId = text(formData, "member_id");
  if (!UUID.test(memberId)) redirect("/members?error=" + encodeURIComponent("Membre introuvable."));
  const { allowed, supabase, user } = await getAccessContext("admin_manage");
  if (!allowed || !user) back(memberId, "error=" + encodeURIComponent("Seul l’administrateur peut changer un rôle."));

  const role = text(formData, "role") as AppRole;
  const active = text(formData, "active") === "true";
  if (!ROLES.includes(role)) back(memberId, "error=" + encodeURIComponent("Rôle invalide."));

  const { data: member } = await supabase.from("members").select("profile_id").eq("id", memberId).maybeSingle();
  if (!member?.profile_id) back(memberId, "error=" + encodeURIComponent("Ce membre n’a pas encore de compte de connexion."));
  // Garde-fou : l’administrateur ne peut pas se retirer ses propres droits par erreur.
  if (member.profile_id === user.id && (role !== "admin" || !active)) back(memberId, "error=" + encodeURIComponent("Tu ne peux pas retirer tes propres droits d’administrateur."));

  const { error } = await supabase.from("profiles").update({ role, active }).eq("id", member.profile_id);
  if (error) back(memberId, "error=" + encodeURIComponent("Le compte n’a pas pu être mis à jour."));

  revalidatePath(`/members/${memberId}`);
  back(memberId, "saved=compte");
}

/** Associe une photo d’identité (déjà envoyée dans l’espace privé de l’administrateur) à la fiche. */
export async function setMemberPhoto(memberId: string, path: string): Promise<string | null> {
  if (!UUID.test(memberId)) return "Membre introuvable.";
  const { allowed, supabase, user, role } = await getAccessContext("members_manage");
  if (!allowed || !user || !can(role, "members_manage")) return "Accès réservé au Bureau.";
  if (!path.startsWith(`${user.id}/card/`) || path.includes("..")) return "Photo invalide.";
  const { error } = await supabase.from("members").update({ photo_path: path }).eq("id", memberId);
  if (error) return "La photo n’a pas pu être associée à la fiche.";
  revalidatePath(`/members/${memberId}`);
  return null;
}
