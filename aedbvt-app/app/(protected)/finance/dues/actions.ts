"use server";

import { revalidatePath } from "next/cache";
import { getAccessContext } from "@/lib/server-access";
import { redirect } from "next/navigation";
import { remindDue, remindedRecently, type DueRow } from "@/lib/dues-reminders";
import { failBack, FEEDBACK, must } from "@/lib/action-feedback";

export async function createDuesCycle(formData:FormData){
  const {allowed,supabase,user}=await getAccessContext("finance_manage");
  if(!allowed||!user) return failBack(FEEDBACK.denied);

  const label=String(formData.get("label")||"").trim();
  const startsOn=String(formData.get("starts_on")||"");
  const endsOn=String(formData.get("ends_on")||"");
  const dueOn=String(formData.get("due_on")||"");
  const amount=Number(formData.get("amount")||0);
  if(!label||!startsOn||!endsOn||!dueOn||amount<=0) return failBack(FEEDBACK.missing);

  await must(supabase.from("membership_dues_cycles").insert({
    label,
    starts_on:startsOn,
    ends_on:endsOn,
    due_on:dueOn,
    amount,
    created_by:user.id,
  }));

  revalidatePath("/finance/dues");
}

export async function openDuesCycle(formData:FormData){
  const {allowed,supabase}=await getAccessContext("finance_manage");
  if(!allowed) return failBack(FEEDBACK.denied);
  const id=String(formData.get("cycle_id")||"");
  if(!id) return failBack(FEEDBACK.missing);
  await must(supabase.rpc("open_dues_cycle",{p_cycle_id:id}));
  revalidatePath("/finance/dues");
  revalidatePath("/finance");
}

export async function closeDuesCycle(formData:FormData){
  const {allowed,supabase}=await getAccessContext("finance_manage");
  if(!allowed) return failBack(FEEDBACK.denied);
  const id=String(formData.get("cycle_id")||"");
  if(!id) return failBack(FEEDBACK.missing);
  await must(supabase.rpc("close_dues_cycle",{p_cycle_id:id}));
  revalidatePath("/finance/dues");
  revalidatePath("/finance");
}

export async function updateMemberDue(formData:FormData){
  const {allowed,supabase}=await getAccessContext("finance_manage");
  if(!allowed) return failBack(FEEDBACK.denied);

  const id=String(formData.get("due_id")||"");
  const waived=Number(formData.get("waived_amount")||0);
  const notes=String(formData.get("notes")||"").trim()||null;
  if(!id||waived<0) return failBack(FEEDBACK.missing);

  await must(supabase.from("member_dues").update({
    waived_amount:waived,
    notes,
    updated_at:new Date().toISOString(),
  }).eq("id",id));

  revalidatePath("/finance/dues");
  revalidatePath("/me");
}

export async function sendDuesReminder(formData:FormData){
  const {allowed,supabase}=await getAccessContext("finance_manage");
  if(!allowed) return failBack(FEEDBACK.denied);
  const dueId=String(formData.get("due_id")||"");
  if(!dueId) return failBack(FEEDBACK.missing);
  const {data:due}=await supabase.from("member_dues_overview")
    .select("id,cycle_label,due_on,balance,current_status,member_id,last_reminded_at")
    .eq("id",dueId)
    .maybeSingle();
  // Double appui ou relance faite il y a moins de 10 minutes : on n’envoie pas deux fois.
  const sent=due&&!remindedRecently(due as DueRow,10/1440)?await remindDue(supabase,due as DueRow):false;
  revalidatePath("/finance/dues");
  const back=String(formData.get("cycle_id")||"");
  const base=back?`/finance/dues?cycle=${encodeURIComponent(back)}&`:"/finance/dues?";
  redirect(`${base}ok=${encodeURIComponent(sent?"Relance envoyée":"Pas de relance : membre à jour, inactif, sans compte, ou déjà relancé à l’instant")}`);
}

/** Relance en un geste tous les membres qui doivent encore, sauf ceux relancés ces 3 derniers jours. */
export async function sendAllDuesReminders(formData:FormData){
  const {allowed,supabase}=await getAccessContext("finance_manage");
  if(!allowed) return failBack(FEEDBACK.denied);
  const cycleId=String(formData.get("cycle_id")||"");
  if(!cycleId) return failBack(FEEDBACK.missing);
  const {data:rows}=await supabase.from("member_dues_overview")
    .select("id,cycle_label,due_on,balance,current_status,member_id,last_reminded_at")
    .eq("cycle_id",cycleId)
    .in("current_status",["due","partial","overdue"]);
  let sent=0;
  for(const row of (rows||[]) as DueRow[]){
    if(remindedRecently(row)) continue;
    if(await remindDue(supabase,row)) sent++;
  }
  revalidatePath("/finance/dues");
  redirect(`/finance/dues?cycle=${cycleId}&ok=${encodeURIComponent(sent?`${sent} relance(s) envoyée(s)`:"Aucune relance à envoyer : tout le monde a été relancé récemment ou est à jour")}`);
}

export async function setAutoReminders(formData:FormData){
  const {allowed,supabase}=await getAccessContext("finance_manage");
  if(!allowed) return failBack(FEEDBACK.denied);
  await must(supabase.rpc("set_dues_auto_reminders",{p_enabled:formData.get("enabled")==="true"}));
  revalidatePath("/finance/dues");
}
