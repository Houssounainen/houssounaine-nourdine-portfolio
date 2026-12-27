"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { sendPushToAll } from "@/lib/push";
import { failBack, FEEDBACK, must } from "@/lib/action-feedback";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function done(path = "/polls", message?: string, error = false) {
  revalidatePath("/polls");
  revalidatePath("/dashboard");
  if (message) redirect(`${path}?${error ? "erreur" : "ok"}=${encodeURIComponent(message)}`);
}

export async function createPoll(formData: FormData) {
  const { allowed, supabase, user } = await getAccessContext("staff");
  if (!allowed || !user) return failBack(FEEDBACK.denied);
  const question = String(formData.get("question") || "").trim().slice(0, 240);
  const details = String(formData.get("details") || "").trim().slice(0, 1000) || null;
  const options = [...new Set(String(formData.get("options") || "").split("\n").map(x => x.trim().slice(0, 120)).filter(Boolean))].slice(0, 12);
  const closes = String(formData.get("closes_at") || "").trim();
  if (question.length < 3 || options.length < 2) return done("/polls", "Une question et au moins deux choix sont nécessaires.", true);
  // Heure de Madagascar (UTC+3) ; une date passée fermerait le sondage avant même sa publication.
  const closesAt = closes ? new Date(closes + (closes.length === 16 ? ":00+03:00" : "T23:59:00+03:00")) : null;
  if (closesAt && (Number.isNaN(closesAt.getTime()) || closesAt.getTime() <= Date.now() + 5 * 60_000)) {
    return done("/polls", "La date de clôture doit être dans le futur.", true);
  }

  const { data: poll, error } = await supabase.from("polls").insert({
    question, details, multiple: formData.get("multiple") === "on",
    closes_at: closesAt ? closesAt.toISOString() : null,
    created_by: user.id,
  }).select("id").single();
  if (error || !poll) return done("/polls", "Le sondage n’a pas pu être créé.", true);
  const { error: optionsError } = await supabase.from("poll_options").insert(options.map((label, position) => ({ poll_id: poll.id, label, position })));
  if (optionsError) {
    // Pas de sondage sans choix : on retire la question restée seule.
    await supabase.from("polls").delete().eq("id", poll.id); // au mieux : ne bloque pas l’action principale
    return done("/polls", "Le sondage n’a pas pu être créé. Réessayez.", true);
  }
  if (formData.get("notify") === "on") {
    await sendPushToAll({ title: "Nouveau sondage AEDBVT", body: question, url: `/polls#poll-${poll.id}`, tag: "poll-" + poll.id }, "announcements").catch(() => undefined);
  }
  done("/polls", "Sondage publié");
}

export async function votePoll(formData: FormData) {
  const { allowed, supabase } = await getAccessContext();
  if (!allowed) return failBack(FEEDBACK.denied);
  const pollId = String(formData.get("poll_id") || "");
  const choices = formData.getAll("option").map(String).filter(x => UUID.test(x));
  if (!UUID.test(pollId) || !choices.length) return done("/polls", "Choisissez au moins une réponse.", true);
  const { error } = await supabase.rpc("cast_poll_vote", { p_poll: pollId, p_options: choices });
  if (error) return done("/polls", /clos/.test(error.message) ? "Ce sondage est clos." : "Votre vote n’a pas pu être enregistré.", true);
  done("/polls", "Vote enregistré");
}

export async function closePoll(formData: FormData) {
  const { allowed, supabase } = await getAccessContext("staff");
  if (!allowed) return failBack(FEEDBACK.denied);
  const pollId = String(formData.get("poll_id") || "");
  if (!UUID.test(pollId)) return failBack(FEEDBACK.missing);
  await must(supabase.from("polls").update({ closed_at: new Date().toISOString() }).eq("id", pollId));
  done("/polls", "Sondage clos");
}

export async function deletePoll(formData: FormData) {
  const { allowed, supabase } = await getAccessContext("staff");
  if (!allowed) return failBack(FEEDBACK.denied);
  const pollId = String(formData.get("poll_id") || "");
  if (!UUID.test(pollId)) return failBack(FEEDBACK.missing);
  await must(supabase.from("polls").delete().eq("id", pollId));
  done("/polls", "Sondage supprimé");
}
