"use server";

import { revalidatePath } from "next/cache";
import { getAccessContext } from "@/lib/server-access";
import { failBack, FEEDBACK, must } from "@/lib/action-feedback";

const stringKeys=[
  "association_name",
  "association_short_name",
  "association_city",
  "association_country",
  "contact_email",
  "contact_phone",
  "official_address",
  "support_email",
  "privacy_email",
  "homepage_message",
  "legal_status_note",
  "administrator_display_name",
  "mobile_money_mvola",
  "mobile_money_orange",
  "mobile_money_airtel",
  "mobile_money_holder",
  "mobile_money_instructions",
] as const;

export async function updateInstitutionalSettings(formData:FormData){
  const {allowed,supabase}=await getAccessContext("admin_manage");
  if(!allowed) return failBack(FEEDBACK.denied);

  const rows:{key:string;value:string;updated_at:string}[]=stringKeys.map((key)=>({
    key,
    value:String(formData.get(key)||"").trim(),
    updated_at:new Date().toISOString(),
  }));

  const dues=Number(formData.get("annual_dues_ariary")||0);
  if(Number.isFinite(dues)&&dues>0){
    rows.push({
      key:"annual_dues_ariary",
      value:String(Math.round(dues)),
      updated_at:new Date().toISOString(),
    });
  }

  rows.push({
    key:"email_notifications_enabled",
    value:formData.get("email_notifications_enabled")==="on"?"true":"false",
    updated_at:new Date().toISOString(),
  });

  for(const row of rows){
    await must(supabase.from("app_settings").upsert(row,{onConflict:"key"}));
  }

  revalidatePath("/admin/settings");
  revalidatePath("/pay");
  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/privacy");
  revalidatePath("/terms");
  revalidatePath("/support");
  revalidatePath("/association");
}
