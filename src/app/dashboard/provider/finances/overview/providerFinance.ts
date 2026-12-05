import { invoiceAmount, invoiceTotals, isInvoiceAwaitingPayment } from "../../../owner/factures/invoicePresentation.ts";
import { hasRecordedPayment, isPaymentInvoice, type PaymentInvoice } from "../../../owner/reglement/paymentPresentation.ts";

export type ProviderFinanceInvoice = PaymentInvoice;

export function parseProviderInvoices(payload: unknown): ProviderFinanceInvoice[] {
  if (!Array.isArray(payload) || payload.some(row => !row || typeof row !== "object" ||
    typeof row.id !== "string" || !("invoice_number" in row) || !("status" in row) ||
    !("total_amount" in row) || !("paid_amount" in row) || !("balance_amount" in row))) {
    throw new Error("Réponse de facturation invalide.");
  }
  return payload;
}

export function financeCurrency(currency: string | null | undefined) {
  const value = typeof currency === "string" ? currency.trim().toUpperCase() : "";
  return /^[A-Z]{3}$/.test(value) ? value : null;
}

function amountOrUnknown(amount: number | null | undefined) {
  return typeof amount === "number" && Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export function providerFinanceAmount(amount: number | null | undefined, currency: string | null | undefined) {
  const value = amountOrUnknown(amount);
  if (value === null) return "Indisponible";
  const code = financeCurrency(currency);
  return code ? invoiceAmount(value, code) : value.toLocaleString("fr-FR", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }) + " (devise non renseignée)";
}

/** Input is the service-invoice contract, never budgets, quotes or Stripe events. */
export function summarizeProviderInvoices(invoices: readonly ProviderFinanceInvoice[] | null) {
  const eligible = (invoices ?? []).filter(isPaymentInvoice);
  const knownCurrency = eligible.filter(row => financeCurrency(row.currency) !== null).map(row => ({
    ...row, currency: financeCurrency(row.currency)!,
    total_amount: amountOrUnknown(row.total_amount), paid_amount: amountOrUnknown(row.paid_amount),
    balance_amount: amountOrUnknown(row.balance_amount),
  }));
  const totals = invoiceTotals(knownCurrency).map(group => ({
    currency: group.currency,
    total: group.total === null ? null : Math.round((group.total + Number.EPSILON) * 100) / 100,
    paid: group.paid === null ? null : Math.round((group.paid + Number.EPSILON) * 100) / 100,
    balance: group.balance === null ? null : Math.round((group.balance + Number.EPSILON) * 100) / 100,
  }));
  const openTotals = invoiceTotals(knownCurrency.filter(row => isInvoiceAwaitingPayment(row.status))).map(group => ({
    currency: group.currency, balance: group.balance === null ? null : Math.round((group.balance + Number.EPSILON) * 100) / 100,
  }));
  return {
    eligible, totals, openTotals,
    history: eligible.filter(hasRecordedPayment),
    unknownCurrencyCount: eligible.length - knownCurrency.length,
    excludedCount: (invoices?.length ?? 0) - eligible.length,
  };
}
