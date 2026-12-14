"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { ROLE_LABELS, type AppRole } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAccessChange } from "@/lib/role-audit";

const ROLES: AppRole[] = ["admin", "bureau", "tresorier", "secretaire", "membre"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MEMBER_COLUMNS = ["id", "profile_id", "member_number", "full_name", "village", "program", "study_level", "phone", "status", "joined_at", "created_by", "created_at", "email", "verification_token", "invitation_sent_at", "account_activated_at", "photo_path"];
const CHILD_TABLES = ["member_dues", "member_service_requests", "election_candidates"];

function text(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim();
}
function done(query: string): never {
  revalidatePath("/admin/roles");
  revalidatePath("/members");
  redirect("/admin/roles?" + query);
}
function fail(message: string): never {
  redirect("/admin/roles?error=" + encodeURIComponent(message));
}

async function adminContext() {
  const context = await getAccessContext("admin_manage");
  if (!context.allowed || !context.user) fail("Seul l’administrateur peut gérer les rôles.");
  return context as typeof context & { user: NonNullable<typeof context.user> };
}

/** Donne un rôle de travail à un membre qui a un compte. */
export async function assignRole(formData: FormData) {
  const { supabase, user } = await adminContext();
  const profileId = text(formData, "profile_id");
  const role = text(formData, "role") as AppRole;
  if (!UUID.test(profileId)) fail("Choisis un membre.");
  if (!ROLES.includes(role)) fail("Rôle invalide.");
  if (profileId === user.id) fail("Ton propre rôle d’administrateur est protégé.");

  const { data: before } = await supabase.from("profiles").select("full_name,role,active").eq("id", profileId).maybeSingle();
  if (!before) fail("Compte introuvable.");
  if (before.role === role) done("saved=" + encodeURIComponent(`${before.full_name} est déjà ${ROLE_LABELS[role]}.`));

  const { error } = await supabase.from("profiles").update({ role, active: true }).eq("id", profileId);
  if (error) fail("Le rôle n’a pas pu être changé.");
  await logAccessChange({ actorId: user.id, profileId, before: { role: before.role, active: before.active }, after: { role, active: true }, note: role === "membre" ? "Rôle retiré" : "Rôle attribué" });
  done("saved=" + encodeURIComponent(role === "membre" ? `${before.full_name} redevient simple membre.` : `${before.full_name} est maintenant ${ROLE_LABELS[role]}.`));
}

/**
 * Passation : le rôle passe d’une personne à une autre en une seule étape.
 * L’ancien titulaire redevient membre ; le poste de l’organigramme peut suivre.
 */
export async function handoverRole(formData: FormData) {
  const { supabase, user } = await adminContext();
  const fromId = text(formData, "from_profile");
  const toId = text(formData, "to_profile");
  const postSlug = text(formData, "post_slug");
  if (!UUID.test(fromId) || !UUID.test(toId)) fail("Choisis l’ancien et le nouveau titulaire.");
  if (fromId === toId) fail("Choisis deux personnes différentes.");
  if (fromId === user.id) fail("Pour transmettre ton rôle d’administrateur, donne d’abord le rôle à la personne, puis demande-lui de te le retirer.");

  const [{ data: from }, { data: to }] = await Promise.all([
    supabase.from("profiles").select("full_name,role,active").eq("id", fromId).maybeSingle(),
    supabase.from("profiles").select("full_name,role,active").eq("id", toId).maybeSingle(),
  ]);
  if (!from || !to) fail("Compte introuvable.");
  const role = from.role as AppRole;
  if (role === "membre") fail(`${from.full_name} n’a pas de rôle à transmettre.`);

  const { error: toError } = await supabase.from("profiles").update({ role, active: true }).eq("id", toId);
  if (toError) fail("La passation a échoué. Rien n’a été changé.");
  const { error: fromError } = await supabase.from("profiles").update({ role: "membre" }).eq("id", fromId);
  if (fromError) fail(`${to.full_name} a reçu le rôle, mais il n’a pas pu être retiré à ${from.full_name}. Retire-le depuis la liste.`);

  let postNote = "";
  if (postSlug) {
    const { data: toMember } = await supabase.from("members").select("id").eq("profile_id", toId).maybeSingle();
    if (toMember) {
      const { error } = await supabase.from("organization_positions").update({ member_id: toMember.id }).eq("slug", postSlug);
      postNote = error ? " Le poste de l’organigramme n’a pas pu suivre." : " Le poste de l’organigramme a suivi.";
    } else postNote = " Le poste n’a pas suivi : le nouveau titulaire n’a pas de fiche membre.";
  }

  await logAccessChange({ actorId: user.id, profileId: toId, before: { role: to.role }, after: { role }, note: `Passation reçue de ${from.full_name}` });
  await logAccessChange({ actorId: user.id, profileId: fromId, before: { role }, after: { role: "membre" }, note: `Passation vers ${to.full_name}` });
  revalidatePath("/organization");
  done("saved=" + encodeURIComponent(`Passation faite : ${to.full_name} est maintenant ${ROLE_LABELS[role]}.${postNote}`));
}

/** Rend l’accès à un compte désactivé. */
export async function reactivateAccount(formData: FormData) {
  const { supabase, user } = await adminContext();
  const profileId = text(formData, "profile_id");
  if (!UUID.test(profileId)) fail("Compte introuvable.");
  const { data: before } = await supabase.from("profiles").select("full_name,role,active").eq("id", profileId).maybeSingle();
  if (!before) fail("Compte introuvable.");
  const { error } = await supabase.from("profiles").update({ active: true }).eq("id", profileId);
  if (error) fail("Le compte n’a pas pu être réactivé.");
  await logAccessChange({ actorId: user.id, profileId, before: { active: before.active }, after: { active: true }, note: "Compte réactivé" });
  done("saved=" + encodeURIComponent(`Le compte de ${before.full_name} est réactivé.`));
}

/**
 * Restaure un membre supprimé, à partir de la copie gardée par le journal d’audit :
 * sa fiche, ses cotisations, ses demandes, ses candidatures et son poste dans l’organigramme.
 */
export async function restoreMember(formData: FormData) {
  const { supabase, user } = await adminContext();
  const logId = Number(text(formData, "log_id"));
  if (!Number.isInteger(logId) || logId <= 0) fail("Élément de corbeille introuvable.");
  const db = createAdminClient() || supabase;

  const { data: log } = await db.from("audit_logs").select("id,record_id,old_data,created_at").eq("id", logId).eq("table_name", "members").eq("action", "DELETE").maybeSingle();
  if (!log?.old_data || !log.record_id) fail("Élément de corbeille introuvable.");
  const memberId = log.record_id;
  const old = log.old_data as Record<string, unknown>;
  const name = String(old.full_name || "Ce membre");

  const { data: existing } = await db.from("members").select("id").eq("id", memberId).maybeSingle();
  if (existing) done("saved=" + encodeURIComponent(`${name} est déjà restauré.`));

  const row: Record<string, unknown> = Object.fromEntries(MEMBER_COLUMNS.filter(key => key in old).map(key => [key, old[key]]));
  const notes: string[] = [];

  // Le compte de connexion doit encore exister et ne pas être relié à une autre fiche.
  if (row.profile_id) {
    const [{ data: profile }, { data: holder }] = await Promise.all([
      db.from("profiles").select("id").eq("id", row.profile_id as string).maybeSingle(),
      db.from("members").select("id").eq("profile_id", row.profile_id as string).maybeSingle(),
    ]);
    if (!profile || holder) { row.profile_id = null; notes.push("son ancien compte n’a pas pu être relié"); }
  }
  if (row.member_number) {
    const { data: taken } = await db.from("members").select("id").eq("member_number", row.member_number as string).maybeSingle();
    if (taken) { row.member_number = null; notes.push("un nouveau numéro lui a été donné"); }
  }
  if (row.created_by) {
    const { data: creator } = await db.from("profiles").select("id").eq("id", row.created_by as string).maybeSingle();
    if (!creator) row.created_by = null;
  }

  const { error } = await db.from("members").insert(row);
  if (error) fail(`La fiche de ${name} n’a pas pu être restaurée.`);

  // Ce qui a été supprimé en même temps que la fiche (même transaction, même horodatage).
  const { data: children } = await db.from("audit_logs").select("table_name,old_data")
    .eq("action", "DELETE").eq("created_at", log.created_at).in("table_name", CHILD_TABLES).eq("old_data->>member_id", memberId);
  let lost = 0;
  for (const child of children || []) {
    const data = child.old_data as Record<string, unknown>;
    const result = child.table_name === "member_dues"
      ? await db.from("member_dues").upsert(data, { onConflict: "cycle_id,member_id" })
      : await db.from(child.table_name).insert(data);
    if (result.error) lost++;
  }

  const { data: posts } = await db.from("audit_logs").select("record_id")
    .eq("table_name", "organization_positions").eq("action", "UPDATE").eq("created_at", log.created_at).eq("old_data->>member_id", memberId);
  for (const post of posts || []) {
    if (post.record_id) await db.from("organization_positions").update({ member_id: memberId }).eq("id", post.record_id).is("member_id", null);
  }

  if (row.profile_id) await db.from("profiles").update({ active: true }).eq("id", row.profile_id as string);

  const admin = createAdminClient();
  if (admin) await admin.from("audit_logs").insert({ actor_id: user.id, table_name: "members", action: "RESTORE", record_id: memberId, new_data: { full_name: name, restored_from: log.id }, changed_fields: ["restored"] });

  if (lost) notes.push(`${lost} élément${lost > 1 ? "s" : ""} lié${lost > 1 ? "s" : ""} n’a pas pu revenir`);
  revalidatePath("/organization");
  done("saved=" + encodeURIComponent(`${name} est restauré${row.profile_id ? " avec son compte" : ""}.` + (notes.length ? " Attention : " + notes.join(", ") + "." : "")));
}
