"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getAccessContext } from "@/lib/server-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { isMvolaApiEnabled, requestMvolaPayment } from "@/lib/mvola";
import { isOperator, normalizePhone, OPERATORS } from "@/lib/mobile-money";
import { notifyTreasury, syncProviderPayment } from "@/lib/mobile-payments-server";

const fail = (message: string) => redirect("/pay?erreur=" + encodeURIComponent(message));
const clean = (error: { message?: string } | null) => (error?.message || "Opération impossible.").replace(/^.*?ERROR:\s*/, "").slice(0, 200);

export async function startPayment(formData: FormData) {
  const context = await getAccessContext();
  if (!context.allowed) redirect("/login");
  const operator = String(formData.get("operator") || "");
  if (!isOperator(operator)) fail("Choisissez un opérateur.");
  const amount = Math.round(Number(formData.get("amount") || 0));
  const phone = normalizePhone(String(formData.get("phone") || ""));
  const cycle = String(formData.get("cycle_id") || "") || null;
  if (!(amount > 0)) fail("Indiquez un montant.");
  if (phone.length !== 10) fail("Indiquez votre numéro au format 03X XX XXX XX.");
  const viaApi = operator === "mvola" && formData.get("mode") === "api" && isMvolaApiEnabled();

  const { data, error } = await context.supabase.rpc("start_mobile_payment", { p_operator: operator, p_cycle_id: cycle, p_amount: amount, p_phone: phone, p_channel: viaApi ? "api" : "manual" });
  if (error || !data) fail(clean(error));
  const payment = data as { id: string; reference: string };

  if (viaApi) {
    const admin = createAdminClient();
    try {
      const result = await requestMvolaPayment({ id: payment.id, reference: payment.reference, amount, payerPhone: phone, description: `Cotisation AEDBVT ${payment.reference}` });
      await admin?.rpc("attach_provider_correlation", { p_id: payment.id, p_correlation: result.serverCorrelationId });
    } catch (error) {
      // MVola a refusé la demande (erreur 4xx) : rien n’a été prélevé, on clôt le paiement.
      // Délai dépassé, coupure réseau ou panne chez MVola (5xx) : la demande a pu arriver et le membre
      // peut encore confirmer sur son téléphone. On ne la marque donc pas « échouée » : elle reste
      // en attente, la trésorerie la vérifie, et le membre ne doit pas payer une seconde fois.
      const refused = error instanceof Error && /^MVOLA_REQUEST_4\d\d$/.test(error.message);
      if (refused) {
        await admin?.rpc("provider_settle_mobile_payment", { p_id: payment.id, p_success: false, p_transaction_id: "", p_payload: { error: "request_refused" } });
        fail("MVola a refusé la demande. Vérifiez le numéro, ou payez manuellement.");
      }
      await notifyTreasury(payment.reference, amount, "MVola (réponse non reçue, à vérifier)");
      revalidatePath("/pay");
      redirect(`/pay?id=${payment.id}&erreur=` + encodeURIComponent("MVola tarde à répondre. Si un message de confirmation arrive sur votre téléphone, validez-le. Sinon, ne payez pas une seconde fois : la trésorerie vérifie ce paiement."));
    }
  }
  revalidatePath("/pay");
  redirect("/pay?id=" + payment.id);
}

export async function submitPayment(formData: FormData) {
  const context = await getAccessContext();
  if (!context.allowed) redirect("/login");
  const id = String(formData.get("id") || "");
  const proof = String(formData.get("proof_path") || "") || null;
  const { data, error } = await context.supabase.rpc("submit_mobile_payment", { p_id: id, p_transaction_id: String(formData.get("transaction_id") || ""), p_proof_path: proof });
  if (error || !data) redirect(`/pay?id=${id}&erreur=` + encodeURIComponent(clean(error)));
  const payment = data as { reference: string; amount: number; operator: string };
  await notifyTreasury(payment.reference, Number(payment.amount), OPERATORS[payment.operator as keyof typeof OPERATORS]?.label || payment.operator);
  revalidatePath("/pay");
  revalidatePath("/finance/mobile");
  redirect("/pay?id=" + id);
}

export async function cancelPayment(formData: FormData) {
  const context = await getAccessContext();
  if (!context.allowed) redirect("/login");
  await context.supabase.rpc("cancel_mobile_payment", { p_id: String(formData.get("id") || "") });
  revalidatePath("/pay");
  redirect("/pay");
}

/** Interrogé par la page pendant qu’un paiement MVola attend la confirmation du membre. */
export async function refreshProviderPayment(id: string) {
  const context = await getAccessContext();
  if (!context.allowed) return null;
  const { data } = await context.supabase.from("mobile_payments").select("id,status").eq("id", id).maybeSingle();
  if (!data) return null;
  if (data.status !== "pending_provider") return data.status as string;
  return syncProviderPayment(id);
}
