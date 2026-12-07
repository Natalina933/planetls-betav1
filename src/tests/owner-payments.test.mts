import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { filterPaymentInvoices, hasOutstandingPayment, isOverduePayment, type PaymentInvoice } from "../app/dashboard/owner/reglement/paymentPresentation.ts";
import { invoiceTotals } from "../app/dashboard/owner/factures/invoicePresentation.ts";
import { validateInvoicePaymentAmount } from "../app/lib/invoicePaymentAmount.ts";

test("Préparation FIN-OWNER-03 : vérifier la devise, le fractionnement et le solde courant", () => {
  const invoice = { currency: "EUR", totalAmount: 100.30, paidAmount: 40.10, balanceAmount: 60.20 };
  const payment = { currency: "EUR", amount: 0.10 };
  assert.deepEqual(validateInvoicePaymentAmount(invoice, payment, true), {
    ok: true, paidAmount: 40.20, balanceAmount: 60.10,
  });
  assert.deepEqual(validateInvoicePaymentAmount(invoice, payment, false), { ok: false, reason: "partial_payment_disallowed" });
  assert.deepEqual(validateInvoicePaymentAmount(invoice, { ...payment, amount: 60.20 }, false), {
    ok: true, paidAmount: 100.30, balanceAmount: 0,
  });
  assert.deepEqual(validateInvoicePaymentAmount(invoice, { ...payment, amount: 60.21 }, true), { ok: false, reason: "balance_conflict" });
  assert.deepEqual(validateInvoicePaymentAmount(invoice, { ...payment, currency: "USD" }, true), { ok: false, reason: "invalid_payment" });
  for (const amount of [0, -1, 0.001, Infinity, NaN]) {
    assert.deepEqual(validateInvoicePaymentAmount(invoice, { ...payment, amount }, true), { ok: false, reason: "invalid_payment" });
  }
  for (const balanceAmount of [null, 60.21, -1]) {
    assert.deepEqual(validateInvoicePaymentAmount({ ...invoice, balanceAmount }, payment, true), {
      ok: false, reason: "invoice_unavailable",
    });
  }
});

const row = (values: Partial<PaymentInvoice> = {}): PaymentInvoice => ({
  id: "invoice", invoice_number: "FAC-001", status: "issued", total_amount: 100,
  paid_amount: 0, balance_amount: 100, currency: "EUR", due_date: "2026-12-10", created_at: "2026-12-01", ...values,
});
const today = "2026-12-05";

test("Règlements : exclure brouillons, annulations et états inconnus, conserver les sources financières", () => {
  const invoices = [row(), row({ status: "draft", total_amount: 9999 }), row({ status: "canceled" }),
    row({ status: null }), row({ status: "unexpected" }), row({ id: "usd", currency: "USD", balance_amount: null, paid_amount: null })];
  const selected = filterPaymentInvoices(invoices, "", "due", today);
  assert.deepEqual(selected.map(item => item.id), ["invoice", "usd"]);
  assert.deepEqual(invoiceTotals(selected), [{ currency: "EUR", total: 100, paid: 0, balance: 100 },
    { currency: "USD", total: 100, paid: null, balance: null }]);
  assert.equal(invoices[1].status, "draft");
});

test("Historique : montants partiels et statut enregistré sans inventer des versements ou une date", () => {
  const invoices = [row(), row({ id: "partial", status: "partially_paid", paid_amount: 40, balance_amount: 60 }),
    row({ id: "paid", status: "paid", paid_amount: null, paid_at: null }),
    row({ id: "reported-only", metadata: { payment_declared: true } })];
  const history = filterPaymentInvoices(invoices, "", "recorded", today);
  assert.deepEqual(history.map(item => item.id), ["partial", "paid"]);
  assert.equal(history[1].paid_amount, null);
  assert.equal(history[1].paid_at, null);
  assert.equal(hasOutstandingPayment(row({ balance_amount: 0 })), false);
  assert.equal(hasOutstandingPayment(row({ balance_amount: -1 })), false);
});

test("Échéances et recherche : jour courant, dates invalides, factures réglées et filtres combinés", () => {
  assert.equal(isOverduePayment(row({ due_date: today }), today), false);
  assert.equal(isOverduePayment(row({ due_date: "2026-12-04" }), today), true);
  assert.equal(isOverduePayment(row({ due_date: "2026-02-31" }), today), false);
  assert.equal(isOverduePayment(row({ due_date: null }), today), false);
  assert.equal(isOverduePayment(row({ status: "paid", due_date: "2026-12-01" }), today), false);
  assert.equal(isOverduePayment(row({ status: "draft", due_date: "2026-12-01" }), today), false);
  const invoices = [row({ id: "late", due_date: "2026-12-04", metadata: { housing_name: "Villa Émeraude" } }), row()];
  assert.deepEqual(filterPaymentInvoices(invoices, " éMERAUDE ", "overdue", today).map(item => item.id), ["late"]);
  assert.equal(filterPaymentInvoices(invoices, "absente", "all", today).length, 0);
});

const native = createRequire(import.meta.url);
const { NextRequest, NextResponse } = native("next/server");
const source = ts.transpileModule(readFileSync(new URL("../app/api/invoices/route.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

test("API factures réutilisée : propriétaire courant imposé, refus avant lecture, aucune mutation", async () => {
  const owner = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";
  for (const role of ["owner", "owner_pro"]) {
    const calls: unknown[][] = [];
    let allowed = true;
    let dbError: { code: string } | null = null;
    const query = {
      select: () => query,
      order: () => query,
      limit: (value: number) => { calls.push(["limit", value]); return query; },
      eq: (key: string, value: string) => { calls.push(["eq", key, value]); return query; },
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: [], error: dbError }).then(resolve),
    };
    const db = { from: (table: string) => { calls.push(["from", table]); return query; } };
    const exports: { GET?: (request: Request) => Promise<Response> } = {};
    new Function("require", "exports", source)((name: string) => {
      if (name === "next/server") return { NextRequest, NextResponse };
      if (name === "@/app/lib/dbServer") return { db };
      if (name === "@/server/auth/roleGuards") return { requireApiRole: async () => allowed ?
        { ok: true, auth: { userId: owner, role } } : { ok: false, response: NextResponse.json({}, { status: 403 }) } };
      return native(name);
    }, exports);
    const response = await exports.GET!(new NextRequest(`http://localhost/api/invoices?limit=200&ownerProfileId=${other}`));
    assert.equal(response.status, 200);
    assert.deepEqual(calls, [["from", "invoices"], ["limit", 200], ["eq", "owner_profile_id", owner]]);
    for (const code of ["PGRST205", "PGRST204", "42P01"]) {
      dbError = { code };
      const unavailable = await exports.GET!(new NextRequest("http://localhost/api/invoices?requireAvailability=true"));
      assert.equal(unavailable.status, 503);
      const legacy = await exports.GET!(new NextRequest("http://localhost/api/invoices"));
      assert.equal(legacy.status, 200);
      assert.deepEqual(await legacy.json(), []);
    }
    allowed = false;
    calls.length = 0;
    assert.equal((await exports.GET!(new NextRequest("http://localhost/api/invoices?limit=200"))).status, 403);
    assert.deepEqual(calls, []);
  }
});
