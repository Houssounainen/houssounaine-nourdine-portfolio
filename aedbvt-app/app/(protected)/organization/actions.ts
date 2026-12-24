"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isStaff } from "@/lib/auth";
import { failBack, FEEDBACK, must } from "@/lib/action-feedback";

export async function assignPosition(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return failBack(FEEDBACK.signedOut);
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!isStaff(profile?.role)) return failBack(FEEDBACK.denied);

  const slug = String(formData.get("slug") || "");
  const memberId = String(formData.get("member_id") || "");
  if (!slug) return failBack(FEEDBACK.missing);

  await must(supabase.from("organization_positions").update({ member_id: memberId || null, updated_at: new Date().toISOString() }).eq("slug", slug));
  revalidatePath("/organization");
  revalidatePath("/association");
}
