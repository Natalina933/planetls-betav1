type InvoicePaymentSnapshot = {
  currency: string | null;
  totalAmount: number | null;
  paidAmount: number | null;
  balanceAmount: number | null;
};

// Factures en numeric(12,2). Calculer en centièmes, sans arrondir un montant saisi.
function toHundredths(amount: number | null) {
  if (amount === null || !Number.isFinite(amount) || amount < 0 || amount > 9_999_999_999.99) return null;
  const hundredths = Math.round(amount * 100);
  return hundredths / 100 === amount ? hundredths : null;
}

// À appeler sur les données courantes de la facture après contrôle des droits.
// La permission de fractionner doit provenir du contrat, jamais de la saisie.
export function validateInvoicePaymentAmount(
  invoice: InvoicePaymentSnapshot,
  payment: { amount: number; currency: string },
  allowsPartialPayment: boolean,
) {
  const total = toHundredths(invoice.totalAmount);
  const paid = toHundredths(invoice.paidAmount);
  const balance = toHundredths(invoice.balanceAmount);
  if (!invoice.currency || !/^[A-Z]{3}$/.test(invoice.currency) ||
      total === null || paid === null || balance === null || total - paid !== balance) {
    return { ok: false, reason: "invoice_unavailable" } as const;
  }

  const amount = toHundredths(payment.amount);
  if (amount === null || amount === 0 || payment.currency !== invoice.currency) {
    return { ok: false, reason: "invalid_payment" } as const;
  }
  if (amount > balance) return { ok: false, reason: "balance_conflict" } as const;
  if (amount < balance && !allowsPartialPayment) {
    return { ok: false, reason: "partial_payment_disallowed" } as const;
  }

  return { ok: true, paidAmount: (paid + amount) / 100, balanceAmount: (balance - amount) / 100 } as const;
}
