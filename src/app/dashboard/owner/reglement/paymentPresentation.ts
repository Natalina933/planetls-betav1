import type { OwnerInvoiceRow } from "../factures/OwnerInvoicesPageClient";
import { invoiceStatusLabel, isInvoiceAwaitingPayment } from "../factures/invoicePresentation.ts";

export type PaymentInvoice = OwnerInvoiceRow & { paid_at?: string | null };
export type PaymentView = "all" | "due" | "recorded" | "overdue";

// An unknown state is not evidence that an invoice has been issued.
export function isPaymentInvoice(invoice: PaymentInvoice) {
  return ["open", "issued", "partially_paid", "paid", "overdue"].includes(invoice.status ?? "");
}

export function hasRecordedPayment(invoice: PaymentInvoice) {
  return invoice.status === "paid" || (typeof invoice.paid_amount === "number" &&
    Number.isFinite(invoice.paid_amount) && invoice.paid_amount > 0);
}

export function hasOutstandingPayment(invoice: PaymentInvoice) {
  return isPaymentInvoice(invoice) && isInvoiceAwaitingPayment(invoice.status) &&
    (invoice.balance_amount === null || (Number.isFinite(invoice.balance_amount) && invoice.balance_amount > 0));
}

export function isOverduePayment(invoice: PaymentInvoice, today: string) {
  if (!hasOutstandingPayment(invoice)) return false;
  const date = invoice.due_date?.slice(0, 10);
  const timestamp = date ? Date.parse(`${date}T00:00:00Z`) : NaN;
  const validDate = date && Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === date;
  return invoice.status === "overdue" || Boolean(validDate && date < today);
}

export function paymentProperty(invoice: PaymentInvoice) {
  for (const key of ["property_label", "housing_name"]) {
    const value = invoice.metadata?.[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return "—";
}

export function filterPaymentInvoices(invoices: PaymentInvoice[], search: string, view: PaymentView, today: string) {
  const term = search.trim().toLocaleLowerCase("fr-FR");
  return invoices.filter(invoice => {
    if (!isPaymentInvoice(invoice)) return false;
    if (view === "due" && !hasOutstandingPayment(invoice)) return false;
    if (view === "recorded" && !hasRecordedPayment(invoice)) return false;
    if (view === "overdue" && !isOverduePayment(invoice, today)) return false;
    return !term || [invoice.invoice_number, paymentProperty(invoice), invoiceStatusLabel(invoice.status), invoice.currency]
      .filter(Boolean).join(" ").toLocaleLowerCase("fr-FR").includes(term);
  });
}
