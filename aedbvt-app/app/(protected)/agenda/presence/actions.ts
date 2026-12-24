"use server";

import { revalidatePath } from "next/cache";
import { getAccessContext } from "@/lib/server-access";
import { failBack, FEEDBACK, must } from "@/lib/action-feedback";

export type CheckInResult =
  | { ok: true; name: string; number: string | null; status: string; already: boolean }
  | { ok: false; message: string };

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function friendly(message?: string) {
  if (!message) return "Pointage impossible.";
  if (/Carte inconnue/.test(message)) return "Carte inconnue : ce QR ne correspond à aucun membre.";
  if (/introuvable/.test(message)) return "Rendez-vous introuvable.";
  if (/Bureau/.test(message)) return "Réservé au Bureau.";
  if (/check_in_member|function|schema cache/.test(message)) return "La présence par QR sera disponible après la mise à jour de la base.";
  return "Pointage impossible.";
}

/** Pointe un membre à partir du contenu du QR de sa carte (lien de vérification) ou de sa fiche. */
export async function checkInMember(kind: string, targetId: string, scanned: string | null, memberId: string | null): Promise<CheckInResult> {
  const { allowed, supabase } = await getAccessContext("staff");
  if (!allowed) return { ok: false, message: "Réservé au Bureau." };
  if (!["event", "meeting"].includes(kind) || !UUID.test(targetId)) return { ok: false, message: "Rendez-vous introuvable." };

  const token = scanned ? scanned.match(UUID)?.[0] || null : null;
  if (scanned && !token) return { ok: false, message: "Ce QR n’est pas une carte de membre AEDBVT." };
  if (!token && !(memberId && UUID.test(memberId))) return { ok: false, message: "Choisissez un membre." };

  const { data, error } = await supabase.rpc("check_in_member", {
    p_kind: kind, p_target: targetId, p_token: token, p_member: token ? null : memberId, p_method: token ? "qr" : "manuel",
  });
  if (error) return { ok: false, message: friendly(error.message) };
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { ok: false, message: "Pointage impossible." };
  revalidatePath(`/agenda/presence/${kind}/${targetId}`);
  revalidatePath("/agenda");
  return { ok: true, name: row.full_name, number: row.member_number, status: row.status, already: Boolean(row.already) };
}

export async function removeCheckIn(formData: FormData) {
  const { allowed, supabase } = await getAccessContext("staff");
  if (!allowed) return failBack(FEEDBACK.denied);
  const id = String(formData.get("id") || "");
  const path = String(formData.get("path") || "/agenda");
  if (!UUID.test(id)) return failBack(FEEDBACK.missing);
  await must(supabase.from("attendance_checkins").delete().eq("id", id));
  revalidatePath(path.startsWith("/agenda/presence/") ? path : "/agenda");
}
