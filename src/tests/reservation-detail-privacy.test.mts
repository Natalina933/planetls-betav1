import * as authorization from "../app/api/_shared/continuousAuthorization.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import * as reservations from "../app/api/_shared/reservations.ts";
import * as schedule from "../app/api/_shared/reservationScheduleChanges.ts";

const source = readFileSync(new URL("../app/api/reservations/[id]/route.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const secret = "FICTIF_INTERDIT";
const ownerNote = "PRIVÉ_PROPRIÉTAIRE";
const conciergeNote = "PRIVÉ_CONCIERGE";
const methods = ["GET", "PATCH"] as const;

async function call(method: typeof methods[number], role = "owner", userId = "o",
  body: Record<string, unknown> = {}, failure = "") {
  const row = {
    id: "r", owner_profile_id: "o", concierge_profile_id: "c", created_by_profile_id: "o",
    owner_notes: ownerNote, concierge_notes: conciergeNote, access_instructions: secret,
    property_id: "p", traveler_first_name: "Léa", guest_count: 3, infants_count: 1,
    check_in_at: "2030-01-01T14:00:00Z", check_out_at: "2030-01-05T10:00:00Z",
    status: "shared", created_at: "2029-12-01", unknown: secret,
    metadata: {
      access_code: secret, password: secret, shared_notes: "Commun", linen_ready: true,
      guest_notes: secret, traveler_operational_notes: secret,
      preparation_override_reason: secret, special_requests: [secret],
      guest_language: { password: secret }, nested: [{ access_code: secret }],
    },
  };
  const mission = { id: "m", title: secret, priority: "urgent", status: "completed",
    metadata: { reservation_step: "checkin", password: secret } };
  const tables: Record<string, unknown> = {
    reservations: row, properties: { name: "Villa", password: secret },
    profiles: [{ id: "o", first_name: "Éva", email: secret }, { id: "c", company_name: "Azur", email: secret }],
    missions: [mission], workflow_events: [{ id: "e", event_type: "reservation_updated", title: secret,
      body: secret, action_href: secret, actor_profile_id: secret, metadata: { schedule_changes: [secret] } }],
  };
  let writes = 0;
  let reads = 0;
  const db = { from(table: string) {
    const result = () => ({ data: tables[table], error: table === "mission_events" ? {} : null });
    const query = {
      select() { return this; }, eq() { return this; }, or() { return this; }, in() { return this; },
      order() { return this; }, limit() { return this; }, contains() { return this; },
      update(values: object) { writes++; Object.assign(row, values); return this; },
      single() { return failure === "update" ? { data: null, error: {} } : result(); },
      maybeSingle() {
        if (table === "reservations" && ++reads === 2 && failure === "reload") return { data: null };
        return result();
      },
      then(resolve: (value: unknown) => void) { resolve(result()); },
    };
    return query;
  } };
  const modules: Record<string, unknown> = {
    "next/server": { NextResponse: { json: Response.json } },
    "@/app/api/_shared/reservations": reservations,
    "@/app/api/_shared/reservationScheduleChanges": schedule,
    "@/app/api/_shared/workflowEvents": { recordWorkflowEvent: async () => {} },
    "@/app/api/_shared/continuousAuthorization": authorization,
    "@/app/api/_shared/stayMissionAssignments": {
      createOrReuseStayMissions: async () => ({ ok: true, missions: [mission] }),
    },
    "@/app/api/_shared/untypedSupabase": { asLooseSupabaseClient: (value: unknown) => value },
    "@/app/lib/dbServer": { db },
    "@/server/auth/roleGuards": { requireApiRole: async (_req: Request, roles: Set<string>) =>
      roles.has(role) ? { ok: true, auth: { role, userId } }
        : { ok: false, response: Response.json({}, { status: 401 }) } },
  };
  const handlers: Record<string, (req: Request, context: object) => Promise<Response>> = {};
  new Function("exports", "require", outputText)(handlers, (name: string) => modules[name]);
  const response = await handlers[method](new Request("http://localhost/api/reservations/r", {
    method, body: method === "PATCH" ? JSON.stringify(body) : undefined,
  }), { params: Promise.resolve({ id: "r" }) });
  const json = await response.json();
  const serialized = JSON.stringify(json);
  assert.ok(!serialized.includes(secret));
  if (userId !== "o" || !["owner", "owner_pro"].includes(role)) assert.ok(!serialized.includes(ownerNote));
  if (userId !== "c" || !["concierge", "concierge_pro"].includes(role)) assert.ok(!serialized.includes(conciergeNote));
  if (response.status >= 400 && response.status < 500) assert.equal(writes, 0);
  return { status: response.status, json, row };
}

test("SEC-01 propriétaire participant", async () => {
  for (const method of methods) for (const role of ["owner", "owner_pro"]) {
    const { json, status } = await call(method, role);
    assert.equal(status, 200);
    assert.equal(json.reservation.owner_notes, ownerNote);
    assert.equal(json.reservation.created_by_profile_id, "o");
  }
});
test("SEC-02 conciergerie participante", async () => {
  for (const method of methods) for (const role of ["concierge", "concierge_pro"]) {
    const { json } = await call(method, role, "c");
    assert.equal(json.reservation.concierge_notes, conciergeNote);
    assert.equal(json.reservation.created_by_profile_id, undefined);
  }
});
test("SEC-03 extérieur refusé", async () => {
  for (const method of methods) assert.equal((await call(method, "owner", "ailleurs")).status, 403);
});
test("SEC-04 non authentifié", async () => {
  for (const method of methods) assert.equal((await call(method, "", "")).status, 401);
});
test("SEC-05 administration sans privilège sur les secrets", async () => {
  for (const method of methods) for (const role of ["admin", "super_admin"]) {
    const { status, json } = await call(method, role, "a");
    assert.equal(status, 200);
    assert.equal(json.reservation.owner_notes, undefined);
    assert.equal(json.reservation.concierge_notes, undefined);
  }
});
test("SEC-06 rôle et identité doivent concorder pour les notes privées", async () => {
  for (const method of methods) for (const [role, id] of [["owner", "c"], ["concierge", "o"], ["admin", "o"]]) {
    const { json } = await call(method, role, id);
    assert.equal(json.reservation.metadata.shared_notes, "Commun");
    assert.equal(json.reservation.owner_notes, undefined);
    assert.equal(json.reservation.concierge_notes, undefined);
  }
});
test("SEC-07 aucun accès en clair et aucune suppression par formulaire vide", async () => {
  for (const method of methods) {
    const { json, row } = await call(method, "concierge", "c", { access_instructions: "" });
    assert.equal(row.access_instructions, secret);
    assert.doesNotMatch(JSON.stringify(json), /"access_instructions"|"accessCode"|"access_code"/);
  }
  const { json } = await call("PATCH", "owner", "o", { access_instructions: secret + "2" });
  assert.deepEqual(json.changed_fields, []);
});
test("SEC-08 métadonnées limitées aux clés et types prévus", async () => {
  for (const method of methods) {
    const { json } = await call(method, "owner", "o", { metadata: { guest_count: [secret] } });
    assert.deepEqual(json.reservation.metadata, { shared_notes: "Commun", linen_ready: true });
  }
});
test("SEC-09 missions imbriquées, propagation partielle et échecs", async () => {
  for (const failure of ["", "update", "reload"]) {
    const { status, json } = await call("PATCH", "concierge", "c", { action: "take_over" }, failure);
    assert.equal(status, failure ? 500 : 200);
    if (!failure) assert.equal(json.take_over.missions[0].id, "m");
    if (failure === "update") assert.equal(json.missions[0].id, "m");
  }
  const { status, json } = await call("PATCH", "owner", "o", { action: "cancel" });
  assert.equal(status, 207);
  assert.deepEqual(json.cancellation.preserved_missions, [{ id: "m", status: "completed" }]);
});
test("SEC-10 séjour, incidents et événements filtrés", async () => {
  for (const method of methods) {
    const { json } = await call(method);
    assert.equal(json.stay.incidents[0].id, "m");
    assert.equal(json.stay.missions[0].step, "checkin");
    assert.deepEqual(json.timeline.find((item: { id: string }) => item.id === "e").metadata, {});
  }
});
test("SEC-11 noms, effectifs, logement et changement horaire conservés", async () => {
  for (const method of methods) {
    const { json } = await call(method, "owner", "o", { check_in_at: "2030-01-01T15:00:00Z" });
    assert.equal(json.reservation.owner_name, "Éva");
    assert.equal(json.reservation.concierge_name, "Azur");
    assert.equal(json.reservation.property_label, "Villa");
    assert.equal(json.reservation.infants_count, 1);
    assert.equal(json.stay.guestCount, 3);
    if (method === "PATCH") {
      assert.deepEqual(json.changed_fields, ["check_in_at"]);
      assert.equal(json.schedule_changes[0].field, "check_in_at");
    }
  }
});
test("SEC-12 refus PATCH avant écriture et modification légitime", async () => {
  for (const [role, id, key] of [["owner", "o", "concierge_notes"], ["concierge", "c", "owner_notes"],
    ["owner", "c", "owner_notes"], ["admin", "a", "concierge_notes"]]) {
    assert.equal((await call("PATCH", role, id, { [key]: "test" })).status, 403);
  }
  assert.equal((await call("PATCH", "owner", "o", { action: "take_over" })).status, 403);
  const { json } = await call("PATCH", "owner", "o", { owner_notes: "Nouvelle note" });
  assert.equal(json.reservation.owner_notes, "Nouvelle note");
});
