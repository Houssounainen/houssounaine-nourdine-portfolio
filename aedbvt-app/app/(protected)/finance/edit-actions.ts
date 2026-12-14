"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getAccessContext } from "@/lib/server-access";
import { can } from "@/lib/access";

/**
 * Corrections des chiffres. Le trésorier et le bureau corrigent et annulent ;
 * seul l’administrateur supprime. Chaque changement est inscrit au journal d’audit
 * par la base (qui, quand, ancienne et nouvelle valeur), et les soldes se recalculent
 * à partir du grand livre.
 */

const text = (formData: FormData, key: string) => String(formData.get(key) || "").trim();
const optional = (formData: FormData, key: string) => text(formData, key) || null;

function back(path: string, error?: string | null): never {
  redirect(error ? `${path}${path.includes("?") ? "&" : "?"}erreur=${encodeURIComponent(error)}` : path);
}

function refresh(...paths: string[]) {
  for (const path of ["/finance", "/finance/dues", "/documents", ...paths]) revalidatePath(path);
}

function readable(message?: string | null) {
  if (!message) return "La modification n’a pas pu être enregistrée.";
  if (/row-level security|permission denied/i.test(message)) return "Cette action est réservée à l’administrateur.";
  return message;
}

/* ———— Paiements de cotisation ———— */

export async function updatePayment(formData: FormData) {
  const { allowed, supabase } = await getAccessContext("finance_manage");
  const id = text(formData, "id");
  const path = text(formData, "back") || "/finance#cotisations";
  if (!allowed || !id) back(path, "Accès refusé.");
  const amount = Number(formData.get("amount") || 0);
  if (!(amount > 0)) back(path, "Le montant doit être supérieur à zéro.");
  const paidOn = text(formData, "paid_on");
  const { error } = await supabase.from("payments").update({
    amount,
    method: text(formData, "method") || "Espèces",
    external_reference: optional(formData, "external_reference"),
    category_id: optional(formData, "category_id"),
    account_id: optional(formData, "account_id"),
    notes: optional(formData, "notes"),
    ...(paidOn ? { paid_at: new Date(paidOn + "T12:00:00+03:00").toISOString() } : {}),
  }).eq("id", id);
  refresh("/receipts/" + id);
  back(path, error ? readable(error.message) : null);
}

export async function cancelPayment(formData: FormData) {
  const { allowed, supabase } = await getAccessContext("finance_manage");
  const id = text(formData, "id");
  const path = text(formData, "back") || "/finance#cotisations";
  if (!allowed || !id) back(path, "Accès refusé.");
  const reason = text(formData, "reason");
  const { data: current } = await supabase.from("payments").select("notes").eq("id", id).maybeSingle();
  const stamp = "Annulé le " + new Date().toLocaleDateString("fr-FR", { timeZone: "Indian/Antananarivo" }) + (reason ? " : " + reason : "");
  const { error } = await supabase.from("payments").update({
    status: "cancelled",
    notes: [current?.notes, stamp].filter(Boolean).join("\n"),
  }).eq("id", id);
  refresh("/receipts/" + id);
  back(path, error ? readable(error.message) : null);
}

export async function deletePayment(formData: FormData) {
  const { allowed, supabase, role } = await getAccessContext("finance_manage");
  const id = text(formData, "id");
  const path = text(formData, "back") || "/finance#cotisations";
  if (!allowed || !id || !can(role, "admin_manage")) back(path, "Seul l’administrateur peut supprimer un paiement.");
  const { data, error } = await supabase.from("payments").delete().eq("id", id).select("id");
  refresh();
  if (!error && !data?.length) back(path, "La suppression des paiements n’est pas encore activée dans la base.");
  back(path, error ? readable(error.message) : null);
}

/* ———— Dépenses ———— */

export async function updateExpense(formData: FormData) {
  const { allowed, supabase } = await getAccessContext("finance_manage");
  const id = text(formData, "id");
  const path = text(formData, "back") || "/finance#depenses";
  if (!allowed || !id) back(path, "Accès refusé.");
  const amount = Number(formData.get("amount") || 0);
  const label = text(formData, "label");
  if (!(amount > 0) || !label) back(path, "Le libellé et un montant supérieur à zéro sont obligatoires.");
  const { error } = await supabase.from("expenses").update({
    label,
    amount,
    spent_at: text(formData, "spent_at") || undefined,
    category_id: optional(formData, "category_id"),
    account_id: optional(formData, "account_id"),
    payment_method: text(formData, "payment_method") || "Espèces",
    reference: optional(formData, "reference"),
    notes: optional(formData, "notes"),
  }).eq("id", id);
  refresh();
  back(path, error ? readable(error.message) : null);
}

export async function deleteExpense(formData: FormData) {
  const { allowed, supabase, role } = await getAccessContext("finance_manage");
  const id = text(formData, "id");
  const path = text(formData, "back") || "/finance#depenses";
  if (!allowed || !id || !can(role, "admin_manage")) back(path, "Seul l’administrateur peut supprimer une dépense.");
  const { error } = await supabase.from("expenses").delete().eq("id", id);
  refresh();
  back(path, error ? readable(error.message) : null);
}

/* ———— Budget ———— */

export async function deleteBudgetLine(formData: FormData) {
  const { allowed, supabase } = await getAccessContext("finance_manage");
  const budgetId = text(formData, "budget_id");
  const categoryId = text(formData, "category_id");
  if (!allowed || !budgetId || !categoryId) back("/finance#budget", "Accès refusé.");
  const { error } = await supabase.from("budget_lines").delete().eq("budget_id", budgetId).eq("category_id", categoryId);
  refresh();
  back("/finance#budget", error ? readable(error.message) : null);
}

export async function reopenBudget(formData: FormData) {
  const { allowed, supabase, role } = await getAccessContext("finance_manage");
  const budgetId = text(formData, "budget_id");
  if (!allowed || !budgetId || !can(role, "admin_manage")) back("/finance#budget", "Seul l’administrateur peut rouvrir un budget approuvé.");
  const { error } = await supabase.from("budget_years").update({ status: "draft", approved_at: null, approved_by: null }).eq("id", budgetId);
  refresh();
  back("/finance#budget", error ? readable(error.message) : null);
}

/* ———— Factures et devis ———— */

export async function updateInvoice(formData: FormData) {
  const { allowed, supabase } = await getAccessContext("finance_manage");
  const id = text(formData, "id");
  const path = "/documents/invoices/" + id;
  if (!allowed || !id) back("/documents", "Accès refusé.");
  const recipient = text(formData, "recipient_name");
  const subject = text(formData, "subject");
  if (!recipient || !subject) back(path, "Le destinataire et l’objet sont obligatoires.");
  const { error } = await supabase.from("invoices").update({
    recipient_name: recipient,
    recipient_email: optional(formData, "recipient_email"),
    recipient_phone: optional(formData, "recipient_phone"),
    recipient_address: optional(formData, "recipient_address"),
    subject,
    due_at: optional(formData, "due_at"),
    notes: optional(formData, "notes"),
  }).eq("id", id);
  refresh(path);
  back(path, error ? readable(error.message) : null);
}

export async function updateInvoiceItem(formData: FormData) {
  const { allowed, supabase } = await getAccessContext("finance_manage");
  const id = text(formData, "id");
  const invoiceId = text(formData, "invoice_id");
  const path = "/documents/invoices/" + invoiceId;
  if (!allowed || !id || !invoiceId) back("/documents", "Accès refusé.");
  const quantity = Number(formData.get("quantity") || 0);
  const unitPrice = Number(formData.get("unit_price") || 0);
  const description = text(formData, "description");
  if (!description || !(quantity > 0) || unitPrice < 0) back(path, "Ligne incomplète.");
  const { error } = await supabase.from("invoice_items").update({ description, quantity, unit_price: unitPrice }).eq("id", id);
  refresh(path);
  back(path, error ? readable(error.message) : null);
}

export async function deleteInvoiceItem(formData: FormData) {
  const { allowed, supabase } = await getAccessContext("finance_manage");
  const id = text(formData, "id");
  const invoiceId = text(formData, "invoice_id");
  const path = "/documents/invoices/" + invoiceId;
  if (!allowed || !id || !invoiceId) back("/documents", "Accès refusé.");
  const { error } = await supabase.from("invoice_items").delete().eq("id", id);
  refresh(path);
  back(path, error ? readable(error.message) : null);
}

export async function deleteInvoicePayment(formData: FormData) {
  const { allowed, supabase, role } = await getAccessContext("finance_manage");
  const id = text(formData, "id");
  const invoiceId = text(formData, "invoice_id");
  const path = "/documents/invoices/" + invoiceId;
  if (!allowed || !id || !invoiceId || !can(role, "admin_manage")) back(path || "/documents", "Seul l’administrateur peut supprimer un règlement.");
  const { error } = await supabase.from("invoice_payments").delete().eq("id", id);
  refresh(path);
  back(path, error ? (/verrouill/i.test(error.message) ? "Cette facture est payée : la correction d’un règlement sera possible après la mise à jour de la base." : readable(error.message)) : null);
}

export async function deleteInvoice(formData: FormData) {
  const { allowed, supabase, role } = await getAccessContext("finance_manage");
  const id = text(formData, "id");
  if (!allowed || !id || !can(role, "admin_manage")) back("/documents/invoices/" + id, "Seul l’administrateur peut supprimer une facture.");
  const { count } = await supabase.from("invoice_payments").select("*", { count: "exact", head: true }).eq("invoice_id", id);
  if (count) back("/documents/invoices/" + id, "Supprimez d’abord les règlements de cette facture.");
  const { error } = await supabase.from("invoices").delete().eq("id", id);
  refresh();
  if (error) back("/documents/invoices/" + id, readable(error.message));
  back("/documents?ok=facture-supprimee");
}

export async function updateQuote(formData: FormData) {
  const { allowed, supabase } = await getAccessContext("documents_manage");
  const id = text(formData, "id");
  const path = "/documents/quotes/" + id;
  if (!allowed || !id) back("/documents", "Accès refusé.");
  const recipient = text(formData, "recipient_name");
  const subject = text(formData, "subject");
  if (!recipient || !subject) back(path, "Le destinataire et l’objet sont obligatoires.");
  const { error } = await supabase.from("quotes").update({
    recipient_name: recipient,
    recipient_email: optional(formData, "recipient_email"),
    recipient_phone: optional(formData, "recipient_phone"),
    recipient_address: optional(formData, "recipient_address"),
    subject,
    valid_until: optional(formData, "valid_until"),
    notes: optional(formData, "notes"),
  }).eq("id", id);
  refresh(path);
  back(path, error ? readable(error.message) : null);
}

export async function updateQuoteItem(formData: FormData) {
  const { allowed, supabase } = await getAccessContext("documents_manage");
  const id = text(formData, "id");
  const quoteId = text(formData, "quote_id");
  const path = "/documents/quotes/" + quoteId;
  if (!allowed || !id || !quoteId) back("/documents", "Accès refusé.");
  const quantity = Number(formData.get("quantity") || 0);
  const unitPrice = Number(formData.get("unit_price") || 0);
  const description = text(formData, "description");
  if (!description || !(quantity > 0) || unitPrice < 0) back(path, "Ligne incomplète.");
  const { error } = await supabase.from("quote_items").update({ description, quantity, unit_price: unitPrice }).eq("id", id);
  refresh(path);
  back(path, error ? readable(error.message) : null);
}

export async function deleteQuoteItem(formData: FormData) {
  const { allowed, supabase } = await getAccessContext("documents_manage");
  const id = text(formData, "id");
  const quoteId = text(formData, "quote_id");
  const path = "/documents/quotes/" + quoteId;
  if (!allowed || !id || !quoteId) back("/documents", "Accès refusé.");
  const { error } = await supabase.from("quote_items").delete().eq("id", id);
  refresh(path);
  back(path, error ? readable(error.message) : null);
}

export async function deleteQuote(formData: FormData) {
  const { allowed, supabase, role } = await getAccessContext("documents_manage");
  const id = text(formData, "id");
  if (!allowed || !id || !can(role, "admin_manage")) back("/documents/quotes/" + id, "Seul l’administrateur peut supprimer un devis.");
  const { error } = await supabase.from("quotes").delete().eq("id", id);
  refresh();
  if (error) back("/documents/quotes/" + id, readable(error.message));
  back("/documents?ok=devis-supprime");
}
