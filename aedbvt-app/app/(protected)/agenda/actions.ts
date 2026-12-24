"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isStaff } from "@/lib/auth";
import { sendPushToAll } from "@/lib/push";
import { failBack, FEEDBACK, must } from "@/lib/action-feedback";

function toToliaraIso(value: string) {
  if (!value) return new Date().toISOString();
  return new Date(value + (value.length === 16 ? ":00+03:00" : "+03:00")).toISOString();
}

async function context() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, role: null };
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  return { supabase, user, role: profile?.role || null };
}

export async function createEvent(formData: FormData) {
  const { supabase, user, role } = await context();
  if (!user || !isStaff(role)) return failBack(FEEDBACK.denied);
  const title = String(formData.get("title") || "").trim();
  const starts = String(formData.get("starts_at") || "").trim();
  if (!title || !starts) return failBack(FEEDBACK.missing);

  const description=String(formData.get("description") || "").trim();
  const location=String(formData.get("location") || "").trim();
  const {error}=await supabase.from("events").insert({
    title,
    description,
    location,
    category: String(formData.get("category") || "Vie associative"),
    starts_at: toToliaraIso(starts),
    ends_at: String(formData.get("ends_at") || "").trim() ? toToliaraIso(String(formData.get("ends_at"))) : null,
    published: true,
    created_by: user.id,
  });
  if(!error){
    await sendPushToAll({
      title:"Nouvel événement AEDBVT",
      body:title+(location?" · "+location:""),
      url:"/agenda",
      tag:"agenda-event",
    },"agenda").catch(()=>undefined);
  }
  revalidatePath("/agenda");
  revalidatePath("/events");
  revalidatePath("/dashboard");
}

export async function createMeeting(formData: FormData) {
  const { supabase, user, role } = await context();
  if (!user || !isStaff(role)) return failBack(FEEDBACK.denied);
  const title = String(formData.get("title") || "").trim();
  const starts = String(formData.get("starts_at") || "").trim();
  if (!title || !starts) return failBack(FEEDBACK.missing);

  const agenda = String(formData.get("agenda") || "").split("\n").map((x) => x.trim()).filter(Boolean);
  const location=String(formData.get("location") || "").trim();
  const {error}=await supabase.from("meetings").insert({
    title,
    starts_at: toToliaraIso(starts),
    location,
    mode: String(formData.get("mode") || "Présentiel"),
    agenda,
    published: true,
    created_by: user.id,
  });
  if(!error){
    await sendPushToAll({
      title:"Nouvelle réunion AEDBVT",
      body:title+(location?" · "+location:""),
      url:"/agenda",
      tag:"agenda-meeting",
    },"agenda").catch(()=>undefined);
  }
  revalidatePath("/agenda");
  revalidatePath("/dashboard");
}

export async function toggleEventRegistration(formData: FormData) {
  const { supabase, user } = await context();
  if (!user) return failBack(FEEDBACK.signedOut);
  const eventId = String(formData.get("event_id") || "");
  const current = String(formData.get("current") || "off");
  if (!eventId) return failBack(FEEDBACK.missing);

  if (current === "on") {
    await must(supabase.from("event_registrations").delete().eq("event_id", eventId).eq("user_id", user.id));
  } else {
    await must(supabase.from("event_registrations").upsert({ event_id: eventId, user_id: user.id, status: "going", updated_at: new Date().toISOString() }));
  }
  revalidatePath("/agenda");
}

export async function toggleMeetingAttendance(formData: FormData) {
  const { supabase, user } = await context();
  if (!user) return failBack(FEEDBACK.signedOut);
  const meetingId = String(formData.get("meeting_id") || "");
  const current = String(formData.get("current") || "off");
  if (!meetingId) return failBack(FEEDBACK.missing);

  if (current === "on") {
    await must(supabase.from("meeting_attendance").delete().eq("meeting_id", meetingId).eq("user_id", user.id));
  } else {
    await must(supabase.from("meeting_attendance").upsert({ meeting_id: meetingId, user_id: user.id, status: "confirmed", updated_at: new Date().toISOString() }));
  }
  revalidatePath("/agenda");
}

export async function saveMeetingMinutes(formData: FormData) {
  const { supabase, role } = await context();
  if (!isStaff(role)) return failBack(FEEDBACK.denied);
  const meetingId = String(formData.get("meeting_id") || "");
  const minutes = String(formData.get("minutes") || "").trim();
  if (!meetingId) return failBack(FEEDBACK.missing);
  await must(supabase.from("meetings").update({ minutes }).eq("id", meetingId));
  revalidatePath("/agenda");
}
