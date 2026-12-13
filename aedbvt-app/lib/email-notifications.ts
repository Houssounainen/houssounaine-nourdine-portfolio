import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Notifications par e-mail (fournisseur Resend, formule gratuite : 100 e-mails par jour,
 * 3 000 par mois). Rien ne part tant que les trois conditions ne sont pas réunies :
 *  1. RESEND_API_KEY et AEDBVT_EMAIL_FROM sont ajoutées dans Vercel ;
 *  2. l’administrateur a coché « Envoyer aussi par e-mail » dans Paramètres ;
 *  3. le membre n’a pas décoché l’e-mail dans ses préférences.
 * Chaque membre reçoit son propre e-mail : aucune adresse n’est visible des autres.
 */

export type EmailCategory = "announcements" | "messages";
export type EmailNotice = { subject: string; text: string; url: string };

export const EMAIL_SETTING_KEY = "email_notifications_enabled";
/** Garde une marge sous la limite gratuite de 100 e-mails par jour. */
const MAX_PER_SEND = 90;

export function isEmailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.AEDBVT_EMAIL_FROM);
}

function appOrigin() {
  const raw = process.env.NEXT_PUBLIC_APP_URL || process.env.AEDBVT_APP_ORIGIN || "";
  return raw.replace(/\/+$/, "");
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));

function render(notice: EmailNotice, name: string) {
  const link = appOrigin() + notice.url;
  const greeting = name ? `Bonjour ${name.split(/\s+/)[0]},` : "Bonjour,";
  const footer = "Vous recevez cet e-mail parce que vous êtes membre de l’AEDBVT. Pour ne plus le recevoir, décochez « E-mail » dans Notifications > Réglages de l’application.";
  const text = `${greeting}\n\n${notice.text}\n\nOuvrir l’application : ${link}\n\n${footer}`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;color:#101828;line-height:1.5">
<p>${escapeHtml(greeting)}</p><p>${escapeHtml(notice.text).replace(/\n/g, "<br>")}</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#2453d6;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none">Ouvrir l’application</a></p>
<p style="color:#667085;font-size:12px">${escapeHtml(footer)}</p></div>`;
  return { text, html };
}

async function emailEnabledByAdmin(admin: NonNullable<ReturnType<typeof createAdminClient>>) {
  const { data } = await admin.from("app_settings").select("value").eq("key", EMAIL_SETTING_KEY).maybeSingle();
  return data?.value === true || data?.value === "true";
}

/** `profileIds` = "all" pour tous les membres actifs. */
export async function sendEmailNotice(profileIds: string[] | "all", notice: EmailNotice, category: EmailCategory, excludeId?: string | null) {
  const result = { configured: isEmailConfigured(), enabled: false, attempted: 0, delivered: 0 };
  if (!result.configured) return result;
  const admin = createAdminClient();
  if (!admin) return result;
  result.enabled = await emailEnabledByAdmin(admin);
  if (!result.enabled) return result;

  let profiles = admin.from("profiles").select("id,full_name").eq("active", true);
  if (profileIds !== "all") {
    const unique = [...new Set(profileIds.filter(Boolean))];
    if (!unique.length) return result;
    profiles = profiles.in("id", unique);
  }
  const { data: people } = await profiles;
  const ids = (people || []).map(person => person.id).filter(id => id !== excludeId);
  if (!ids.length) return result;

  const [{ data: members }, { data: preferences }] = await Promise.all([
    admin.from("members").select("profile_id,email").in("profile_id", ids).not("email", "is", null),
    admin.from("notification_preferences").select("*").in("profile_id", ids),
  ]);
  const prefs = new Map((preferences || []).map((row: Record<string, unknown>) => [row.profile_id as string, row]));
  const names = new Map((people || []).map(person => [person.id, person.full_name as string]));
  const recipients = (members || [])
    .filter(member => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(member.email || "")))
    .filter(member => {
      const pref = prefs.get(member.profile_id);
      return pref?.email !== false && pref?.[category] !== false;
    })
    .slice(0, MAX_PER_SEND);
  if (!recipients.length) return result;

  const batch = recipients.map(member => {
    const body = render(notice, names.get(member.profile_id) || "");
    return { from: process.env.AEDBVT_EMAIL_FROM, to: [String(member.email)], subject: notice.subject, text: body.text, html: body.html };
  });
  result.attempted = batch.length;
  try {
    const response = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(batch),
    });
    if (response.ok) result.delivered = batch.length;
  } catch {
    // Un e-mail qui échoue ne doit jamais bloquer la publication.
  }
  return result;
}
