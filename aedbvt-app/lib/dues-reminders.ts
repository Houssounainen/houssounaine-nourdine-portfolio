import { sendPushToProfiles } from "@/lib/push";

type Client = { from: (table: string) => any };
export type DueRow = { id: string; cycle_label: string; due_on: string; balance: number | string; current_status: string; member_id: string; last_reminded_at?: string | null };

const TZ = "Indian/Antananarivo";
export const todayInTulear = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });

/** Jours entre aujourd’hui (heure de Tuléar) et l’échéance : négatif avant, positif après. */
export function daysAfterDue(dueOn: string) {
  return Math.round((new Date(todayInTulear() + "T12:00:00Z").getTime() - new Date(dueOn + "T12:00:00Z").getTime()) / 864e5);
}

/** Relance automatique : 7 jours avant, le jour même, puis 14 et 30 jours après l’échéance. */
export function isAutoReminderDay(dueOn: string) {
  return [-7, 0, 14, 30].includes(daysAfterDue(dueOn));
}

export function remindedRecently(row: Pick<DueRow, "last_reminded_at">, days = 3) {
  return Boolean(row.last_reminded_at && Date.now() - new Date(row.last_reminded_at).getTime() < days * 864e5);
}

function message(row: DueRow) {
  const balance = Number(row.balance).toLocaleString("fr-FR");
  const date = new Date(row.due_on + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: TZ });
  const delta = daysAfterDue(row.due_on);
  const when = delta < 0 ? `échéance le ${date}` : delta === 0 ? "échéance aujourd’hui" : `échéance passée depuis le ${date}`;
  return `Cotisation ${row.cycle_label} : reste ${balance} Ar à régler, ${when}. Vous pouvez payer par mobile money dans l’application.`;
}

/** Relance un membre : notification dans l’app et sur le téléphone. Gratuit, aucun SMS. */
export async function remindDue(client: Client, row: DueRow): Promise<boolean> {
  if (!["due", "partial", "overdue"].includes(row.current_status) || Number(row.balance) <= 0) return false;
  const { data: member } = await client.from("members").select("profile_id,status").eq("id", row.member_id).maybeSingle();
  // Membre sorti de l’association ou compte suspendu : pas de relance.
  if (!member?.profile_id || member.status === "inactive") return false;
  const { data: profile } = await client.from("profiles").select("active").eq("id", member.profile_id).maybeSingle();
  if (profile && profile.active === false) return false;
  const body = message(row);
  const { error } = await client.from("internal_notifications").insert({
    recipient_id: member.profile_id, kind: row.current_status === "overdue" ? "warning" : "info",
    title: "Cotisation AEDBVT", message: body, href: "/pay",
  });
  if (error) return false;
  await sendPushToProfiles([member.profile_id], { title: "Cotisation AEDBVT", body, url: "/pay", tag: "membership-dues" }, "announcements").catch(() => undefined);
  const { data: current } = await client.from("member_dues").select("reminder_count").eq("id", row.id).maybeSingle();
  await client.from("member_dues").update({
    last_reminded_at: new Date().toISOString(),
    reminder_count: Number(current?.reminder_count || 0) + 1,
    updated_at: new Date().toISOString(),
  }).eq("id", row.id);
  return true;
}
