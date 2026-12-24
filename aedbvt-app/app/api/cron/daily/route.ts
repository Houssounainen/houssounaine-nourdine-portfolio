import { createAdminClient } from "@/lib/supabase/admin";
import { sendPushToProfiles } from "@/lib/push";
import { isAutoReminderDay, remindDue, remindedRecently, todayInTulear, type DueRow } from "@/lib/dues-reminders";

export const dynamic = "force-dynamic";

/**
 * Tâche quotidienne (cron Vercel, 8 h à Tuléar) :
 * 1. souhaite l’anniversaire des membres nés ce jour ;
 * 2. envoie les relances de cotisation automatiques, si le trésorier les a activées.
 * Chaque étape vérifie ce qui a déjà été envoyé aujourd’hui : un second appel n’envoie rien de plus.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false }, { status: 401 });
  }
  const admin = createAdminClient();
  if (!admin) return Response.json({ ok: false, reason: "config" }, { status: 503 });

  const today = todayInTulear();
  const [year, month, day] = today.split("-").map(Number);
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const startOfDay = new Date(today + "T00:00:00+03:00").toISOString();

  // 1. Anniversaires
  let birthdays = 0;
  const { data: born, error: bornError } = await admin.from("members").select("profile_id,full_name,birth_date").eq("status", "active").not("birth_date", "is", null).not("profile_id", "is", null);
  if (!bornError) {
    const celebrated = (born || []).filter((m: { birth_date: string }) => {
      const [, mm, dd] = m.birth_date.split("-").map(Number);
      return (mm === month && dd === day) || (!leap && mm === 2 && dd === 29 && month === 2 && day === 28);
    });
    for (const member of celebrated as { profile_id: string; full_name: string }[]) {
      const { count } = await admin.from("internal_notifications").select("id", { count: "exact", head: true })
        .eq("recipient_id", member.profile_id).eq("title", "Joyeux anniversaire !").gte("created_at", startOfDay);
      if (count) continue;
      const first = member.full_name.split(/\s+/)[0] || "";
      const body = `Toute l’AEDBVT vous souhaite un très joyeux anniversaire, ${first} ! Belle journée à vous.`;
      const { error } = await admin.from("internal_notifications").insert({ recipient_id: member.profile_id, kind: "info", title: "Joyeux anniversaire !", message: body, href: "/dashboard" });
      if (error) continue;
      await sendPushToProfiles([member.profile_id], { title: "Joyeux anniversaire !", body, url: "/dashboard", tag: "birthday" }, "community").catch(() => undefined);
      birthdays++;
    }
  }

  // 2. Relances de cotisation automatiques
  let reminders = 0;
  const { data: setting } = await admin.from("app_settings").select("value").eq("key", "dues_auto_reminders").maybeSingle();
  if (setting?.value === true || setting?.value === "true") {
    const { data: rows } = await admin.from("member_dues_overview")
      .select("id,cycle_label,due_on,balance,current_status,member_id,last_reminded_at")
      .eq("cycle_status", "open").in("current_status", ["due", "partial", "overdue"]);
    for (const row of (rows || []) as DueRow[]) {
      if (!row.due_on || !isAutoReminderDay(row.due_on) || remindedRecently(row, 1)) continue;
      if (await remindDue(admin, row)) reminders++;
    }
  }

  return Response.json({ ok: true, date: today, birthdays, reminders }, { headers: { "Cache-Control": "no-store" } });
}
