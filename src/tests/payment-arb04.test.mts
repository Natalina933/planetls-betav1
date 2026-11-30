import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as billingShared from "../app/api/billing/shared.ts";

const require = createRequire(import.meta.url);
const nextServer = require("next/server");
const auth = { userId: "profile-fixture", role: "concierge" };
const webhookSecret = "fixture-webhook";

function loadRoute(path: string) {
  const calls = { stripe: [] as URLSearchParams[], updates: [] as Record<string, unknown>[], history: [] as unknown[] };
  const stripeSession = { id: "fixture-session", url: "https://example.test/checkout", mode: "subscription",
    payment_status: "paid", metadata: { user_id: auth.userId, plan: "concierge_pro_monthly" } };
  const db = {
    from(table: string) {
      assert.equal(table, "profiles");
      const query = {
        select() { return query; },
        eq() { return query; },
        single() { return { data: { id: auth.userId, role: auth.role } }; },
        maybeSingle() { return query.single(); },
        update(values: Record<string, unknown>) { calls.updates.push(values); return query; },
      };
      return query;
    },
  };
  const dependencies: Record<string, unknown> = {
    "next/server": nextServer,
    "@/app/lib/apiAuth": { getApiAuthContext: async () => auth },
    "@/app/lib/dbServer": { db },
    "@/app/api/billing/shared": billingShared,
    "@/app/lib/stripeHistory": { recordStripeEvent: async (event: unknown) => calls.history.push(event) },
  };
  const exports = {} as { POST: (request: Request, context?: unknown) => Response | Promise<Response> };
  const source = readFileSync(new URL(`../app/api/billing/${path}/route.ts`, import.meta.url), "utf8");
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, URLSearchParams,
    process: { env: { STRIPE_SECRET_KEY: "fixture-key", STRIPE_PRICE_CONCIERGE_PRO_MONTHLY: "price-fixture", STRIPE_WEBHOOK_SECRET: webhookSecret } },
    console: { warn() {}, error() {} },
    require(name: string) { assert.ok(Object.hasOwn(dependencies, name), name); return dependencies[name]; },
    async fetch(_url: string, options?: { body?: string }) {
      calls.stripe.push(new URLSearchParams(options?.body));
      return Response.json(stripeSession);
    },
  });
  return { post: exports.POST, calls, stripeSession };
}

function request(path: string, body: unknown = {}) {
  return new nextServer.NextRequest(`http://localhost/api/billing/${path}`, {
    method: "POST", body: JSON.stringify(body),
  });
}

function event(type: string, object: unknown, valid = true) {
  const payload = JSON.stringify({ type, data: { object } });
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", webhookSecret).update(`${timestamp}.${payload}`).digest("hex");
  return new Request("http://localhost/api/billing/webhook", {
    method: "POST", body: payload,
    headers: { "stripe-signature": `t=${timestamp},v1=${valid ? signature : "0".repeat(64)}` },
  });
}

test("les routes prestation refusent les accès directs, pour tout rôle et sans effet", async () => {
  for (const action of ["checkout", "sync"]) {
    const { post, calls } = loadRoute(`invoices/[id]/${action}`);
    for (const role of ["", "owner", "owner_pro", "concierge", "concierge_pro", "provider", "admin", "super_admin"]) {
      auth.role = role;
      auth.userId = role ? "profile-fixture" : "";
      const response = await post(request(`invoices/invoice-fixture/${action}`, { session_id: "fixture-session" }),
        { params: Promise.resolve({ id: "invoice-fixture" }) });
      assert.equal(response.status, 410);
    }
    assert.deepEqual(calls, { stripe: [], updates: [], history: [] });
  }
});

test("les événements de prestation falsifiés sont rejetés et les événements signés restent à rapprocher", async () => {
  const { post, calls } = loadRoute("webhook");
  const session = { id: "fixture-session", mode: "payment", payment_status: "paid", amount_total: 1500,
    currency: "eur", metadata: { invoice_id: "invoice-fixture", user_id: "profile-fixture" } };
  assert.equal((await post(event("checkout.session.completed", session, false))).status, 400);
  for (const [type, data] of [
    ["checkout.session.completed", session],
    ["checkout.session.completed", session],
    ["checkout.session.completed", { ...session, amount_total: 1, currency: "usd", metadata: {} }],
    ["checkout.session.async_payment_succeeded", session],
    ["checkout.session.expired", { ...session, payment_status: "unpaid" }],
  ] as const) {
    assert.equal((await post(event(type, data))).status, 503);
  }
  assert.deepEqual(calls, { stripe: [], updates: [], history: [] });
});

test("Concierge Pro conserve le prix configuré et les autorisations de checkout", async () => {
  const { post, calls } = loadRoute("checkout");
  const subscribe = () => post(request("checkout", { plan: "concierge_pro_monthly" }));
  auth.userId = "";
  assert.equal((await subscribe()).status, 401);
  auth.userId = "profile-fixture";
  auth.role = "provider";
  assert.equal((await subscribe()).status, 403);
  assert.equal(calls.stripe.length, 0);
  auth.role = "concierge";
  assert.equal((await subscribe()).status, 200);
  assert.equal(calls.stripe.length, 1);
  assert.equal(calls.stripe[0].get("mode"), "subscription");
  assert.equal(calls.stripe[0].get("line_items[0][price]"), "price-fixture");
  assert.equal(calls.stripe[0].get("subscription_data[metadata][plan]"), "concierge_pro_monthly");
});

test("Concierge Pro conserve activation, synchronisation et résiliation sans mutation de facture", async () => {
  auth.userId = "profile-fixture";
  auth.role = "concierge";
  const sync = loadRoute("sync");
  assert.equal((await sync.post(request("sync", { session_id: "fixture-session" }))).status, 200);
  assert.equal(sync.calls.updates[0].role, "concierge_pro");
  const { post, calls, stripeSession } = loadRoute("webhook");
  assert.equal((await post(event("checkout.session.completed", stripeSession))).status, 200);
  assert.equal(calls.updates[0].role, "concierge_pro");
  auth.role = "concierge_pro";
  assert.equal((await post(event("customer.subscription.deleted", {
    id: "fixture-subscription", status: "canceled", metadata: stripeSession.metadata,
  }))).status, 200);
  assert.equal(calls.updates[1].role, "concierge");
  assert.equal(calls.history.length, 2);
  assert.equal(calls.stripe.length, 0);
});
