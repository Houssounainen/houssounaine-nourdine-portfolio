"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isStaff } from "@/lib/auth";
import { sendPushToAll } from "@/lib/push";
import { sendEmailNotice } from "@/lib/email-notifications";
import { failBack, FEEDBACK, must } from "@/lib/action-feedback";

async function staffContext() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, allowed: false };
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  return { supabase, user, allowed: isStaff(profile?.role) };
}

export async function createAnnouncement(formData: FormData) {
  const { supabase, user, allowed } = await staffContext();
  if (!user || !allowed) return failBack(FEEDBACK.denied);
  const title = String(formData.get("title") || "").trim();
  const message = String(formData.get("message") || "").trim();
  if (!title || !message) return failBack(FEEDBACK.missing);

  const level=String(formData.get("level") || "info");
  const {error}=await supabase.from("announcements").insert({
    title,
    message,
    level,
    pinned: formData.get("pinned") === "on",
    published_at: new Date().toISOString(),
    created_by: user.id,
  });

  if(!error){
    await sendPushToAll({
      title:level==="urgent"?"AEDBVT · Urgent":"AEDBVT · "+title,
      body:message,
      url:"/announcements",
      tag:"announcement",
    },"announcements").catch(()=>undefined);
    await sendEmailNotice("all",{
      subject:(level==="urgent"?"AEDBVT · Urgent : ":"AEDBVT · ")+title,
      text:message,
      url:"/announcements",
    },"announcements",user.id).catch(()=>undefined);
  }

  revalidatePath("/announcements");
  revalidatePath("/dashboard");
}

export async function toggleAnnouncementPin(formData: FormData) {
  const { supabase, allowed } = await staffContext();
  if (!allowed) return failBack(FEEDBACK.denied);
  const id = String(formData.get("id") || "");
  const next = String(formData.get("next") || "false") === "true";
  if (!id) return failBack(FEEDBACK.missing);
  await must(supabase.from("announcements").update({ pinned: next, updated_at: new Date().toISOString() }).eq("id", id));
  revalidatePath("/announcements");
  revalidatePath("/dashboard");
}
