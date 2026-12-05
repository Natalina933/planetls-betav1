import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { parseProviderInvoices, providerFinanceAmount, summarizeProviderInvoices, type ProviderFinanceInvoice } from "../app/dashboard/provider/finances/overview/providerFinance.ts";

const row = (values: Partial<ProviderFinanceInvoice> = {}): ProviderFinanceInvoice => ({
  id: "invoice", invoice_number: "FAC-001", status: "issued", total_amount: 100,
  paid_amount: 0, balance_amount: 100, currency: "EUR", due_date: null, created_at: null, ...values,
});

test("Absence de données et montant réellement nul restent distincts", () => {
  assert.deepEqual(summarizeProviderInvoices(null).totals, []);
  assert.deepEqual(summarizeProviderInvoices([]).totals, []);
  const zero = summarizeProviderInvoices([row({ total_amount: 0, paid_amount: 0, balance_amount: 0 })]);
  assert.deepEqual(zero.totals, [{ currency: "EUR", total: 0, paid: 0, balance: 0 }]);
  assert.match(providerFinanceAmount(0, "EUR"), /0,00/);
  assert.equal(providerFinanceAmount(null, "EUR"), "Indisponible");
  assert.equal(providerFinanceAmount(undefined, "EUR"), "Indisponible");
});

test("Brouillons, annulations, devis et budgets ne créent pas de somme exigible", () => {
  const source = [row(), ...["draft", "canceled", "accepted", "completed", null].map(status => row({ status, total_amount: 9999 })),
    row({ id: "paid", status: "paid", total_amount: 40, paid_amount: 40, balance_amount: 0 })];
  const view = summarizeProviderInvoices(source);
  assert.deepEqual(view.eligible.map(item => item.id), ["invoice", "paid"]);
  assert.equal(view.excludedCount, 5);
  assert.deepEqual(view.openTotals, [{ currency: "EUR", balance: 100 }]);
  assert.deepEqual(summarizeProviderInvoices([row({ status: "paid", balance_amount: 999 })]).openTotals, []);
  assert.deepEqual(source[1].total_amount, 9999);
});

test("Les devises sont séparées, une devise absente n’est jamais remplacée par EUR", () => {
  const view = summarizeProviderInvoices([row(), row({ currency: "usd", total_amount: 50, paid_amount: 20, balance_amount: 30 }),
    row({ currency: null, total_amount: 999 }), row({ currency: "Multi-devise", total_amount: 888 })]);
  assert.deepEqual(view.totals, [{ currency: "EUR", total: 100, paid: 0, balance: 100 },
    { currency: "USD", total: 50, paid: 20, balance: 30 }]);
  assert.equal(view.unknownCurrencyCount, 2);
  assert.match(providerFinanceAmount(0, null), /0,00.*devise non renseignée/);
});

test("Un montant absent ou invalide rend son agrégat inconnu, sans zéro ni déduction du solde", () => {
  const view = summarizeProviderInvoices([row(), row({ total_amount: null, paid_amount: null, balance_amount: null })]);
  assert.deepEqual(view.totals, [{ currency: "EUR", total: null, paid: null, balance: null }]);
  for (const invalid of [-1, NaN, Infinity]) {
    assert.equal(summarizeProviderInvoices([row({ total_amount: invalid })]).totals[0].total, null);
    assert.equal(providerFinanceAmount(invalid, "EUR"), "Indisponible");
  }
  const cents = summarizeProviderInvoices([row({ total_amount: 0.1 }), row({ total_amount: 0.2 })]);
  assert.equal(cents.totals[0].total, 0.3);
});

test("Les événements d’abonnement, les devis et les interventions ne satisfont pas le contrat de factures", () => {
  const subscription = { id: "subscription", status: "paid", amount: 4900, currency: "EUR", type: "subscription" };
  assert.throws(() => parseProviderInvoices({ events: [subscription], subscription: {} }), /invalide/);
  assert.throws(() => parseProviderInvoices([subscription]), /invalide/);
  assert.throws(() => parseProviderInvoices([{ id: "quote", status: "accepted", total_amount: 900 }]), /invalide/);
  assert.throws(() => parseProviderInvoices([{ id: "intervention", status: "completed", budget_amount: 1000 }]), /invalide/);
  assert.deepEqual(parseProviderInvoices([]), []);
});

test("L’historique est un relevé de factures, pas une confirmation issue d’une déclaration ou d’un budget", () => {
  const view = summarizeProviderInvoices([row({ id: "declared", metadata: { payment_declared: true } }),
    row({ id: "partial", status: "partially_paid", paid_amount: 20, balance_amount: 80 }),
    row({ id: "settled", status: "paid", paid_amount: null, paid_at: null })]);
  assert.deepEqual(view.history.map(item => item.id), ["partial", "settled"]);
  assert.equal(view.history[1].paid_amount, null);
  assert.equal(view.history[1].paid_at, null);
});

const native = createRequire(import.meta.url);
const { NextRequest, NextResponse } = native("next/server");
const compile = (file: string) => ts.transpileModule(readFileSync(new URL(`../app/api/${file}`, import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

test("Les quatre rôles Artisan lisent leurs factures et restent refusés avant toute lecture d’abonnement", async () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";
  for (const role of ["provider", "provider_pro", "artisan", "artisan_pro"]) {
    const calls: unknown[][] = [];
    let allowed = true;
    const query = {
      select: () => query, order: () => query, limit: () => query,
      eq: (field: string, value: string) => { calls.push([field, value]); return query; },
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve),
    };
    const db = { from: (table: string) => { calls.push(["from", table]); return query; } };
    const exports: { GET?: (req: Request) => Promise<Response> } = {};
    new Function("require", "exports", compile("invoices/route.ts"))((name: string) => {
      if (name === "next/server") return { NextRequest, NextResponse };
      if (name === "@/app/lib/dbServer") return { db };
      if (name === "@/server/auth/roleGuards") return { requireApiRole: async (_req: unknown, roles: Set<string>) => {
        assert.ok(roles.has(role));
        return allowed ? { ok: true, auth: { userId: id, role } } : { ok: false, response: NextResponse.json({}, { status: 403 }) };
      } };
      return native(name);
    }, exports);
    assert.equal((await exports.GET!(new NextRequest("http://localhost/api/invoices?limit=200&providerId=" + other))).status, 200);
    assert.deepEqual(calls, [["from", "invoices"], ["concierge_profile_id", id]]);
    calls.length = 0; allowed = false;
    assert.equal((await exports.GET!(new NextRequest("http://localhost/api/invoices"))).status, 403);
    assert.deepEqual(calls, []);

    const billing: { GET?: (req: Request) => Promise<Response> } = {};
    new Function("require", "exports", compile("billing/history/route.ts"))((name: string) => {
      if (name === "next/server") return { NextRequest, NextResponse };
      if (name === "@/app/lib/apiAuth") return { getApiAuthContext: async () => ({ userId: id, role }) };
      if (name === "@/app/lib/dbServer") return { db };
      if (name === "@/app/lib/stripeHistory") return {};
      throw new Error(name);
    }, billing);
    assert.equal((await billing.GET!(new NextRequest("http://localhost/api/billing/history"))).status, 403);
    assert.deepEqual(calls, []);
  }
});
