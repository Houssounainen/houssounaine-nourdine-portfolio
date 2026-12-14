import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Note un changement de rôle ou d’accès dans le journal d’audit.
 * Les comptes (profiles) n’ont pas de journal automatique : on l’écrit ici, côté serveur.
 * Sans clé serveur (version d’essai), rien n’est écrit et l’action continue.
 */
export async function logAccessChange(input: {
  actorId: string;
  profileId: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  note: string;
}) {
  const admin = createAdminClient();
  if (!admin) return;
  const changed = Object.keys(input.after).filter(key => input.before[key] !== input.after[key]);
  await admin.from("audit_logs").insert({
    actor_id: input.actorId,
    table_name: "profiles",
    action: "UPDATE",
    record_id: input.profileId,
    old_data: input.before,
    new_data: { ...input.after, note: input.note },
    changed_fields: changed.length ? changed : ["note"],
  });
}
