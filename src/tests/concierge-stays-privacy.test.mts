import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import * as reservations from "../app/api/_shared/reservations.ts";
import * as listings from "../app/lib/listingReferences.ts";

import * as center from "../app/lib/travelerStayCenter.ts";
import * as adapter from "../app/lib/travelerStaySupabase.ts";

const source = readFileSync(new URL("../app/api/concierge/stays/route.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const forbidden = "FICTIF_CONFIDENTIEL";
const participants = { owner_profile_id: "o", concierge_profile_id: "a" };
const base = {
  ...participants, id: "r", property_id: "p", channel: "Direct", external_reference: "REF-1",
  traveler_first_name: "Léa", traveler_last_name: "Test", traveler_email: forbidden, traveler_phone: forbidden,
  check_in_at: "2030-06-02", check_out_at: "2030-06-08", status: "shared",
  guest_count: null, adults_count: 2, infants_count: null, children_count: 0, pets_count: 0,
  access_instructions: forbidden, owner_notes: forbidden, concierge_notes: forbidden,
  metadata: {
    access_code: forbidden, guest_notes: forbidden, guest_email: forbidden, guest_count: 2,
    guest_baby: true, guest_infants: 1, housing_id: 7, traveler_stay_status: "ready_for_arrival",
    preparation_override: true, preparation_override_reason: forbidden, messages_count: 3, previous_stays: 2, baby_bed_requested: true, linen_ready: false, keys_available: { password: forbidden },
    special_requests: [forbidden], nested: { password: forbidden }, traveler_operational_notes: forbidden,
  },
};
const mission = {
  ...participants, id: "m", reservation_id: "r", status: "completed", priority: "urgent",
  scheduled_start: "2030-06-02", title: forbidden, description: forbidden, amount: 98765, currency: "EUR",
  metadata: { reservation_workflow: true, reservation_step: "cleaning", access_code: forbidden },
};
type Row = Record<string, unknown>;
async function call(userId = "a", stayId = "", role = "concierge", legacy = false, params = "", timeRows: Row[] = []) {
  const tables: Record<string, Row[]> = {
    reservations: [
      base,
      { ...base, id: "other", concierge_profile_id: "b", property_id: null, metadata: { housing_id: 7 } },
      { ...base, id: "early", check_in_at: "2030-05-01", guest_count: 4, infants_count: 2,
        property_id: "foreign", metadata: { housing_id: 7 } },
      { ...base, id: "zero", infants_count: 0, children_count: null, guest_count: null, check_in_at: "2030-07-01" },
      ...timeRows,
    ],
    missions: [
      { ...mission, metadata: { ...mission.metadata, reservation_workflow_id: "r" } },
      { ...mission, id: "b-only", reservation_id: null, concierge_profile_id: "b", metadata: { guest_name: "Tenant B" } },
      { ...mission, id: "wrong-owner", owner_profile_id: "someone" },
      { ...mission, id: "old", reservation_id: null, status: "scheduled", metadata: {
        reservation_workflow_id: "history", reservation_workflow: true, guest_name: "Luc", guest_baby: true,
        access_code: forbidden, guest_notes: forbidden, guest_phone: forbidden, traveler_operational_notes: forbidden,
        guest_adults: 3, guest_children: 0, guest_infants: null, special_requests: [forbidden],
        reservation_step: forbidden, stay_status: forbidden, property_label: "Studio",
        check_in: "2030-07-01", check_out: "2030-07-05",
      } },
      { ...mission, id: "solo", reservation_id: null, metadata: { guest_name: "Lou", guest_infants: 2,
        guest_count: 5, guest_children: 0, access_code: forbidden, guest_baby: true, guest_email: forbidden } },
    ],
    profiles: [{ id: "o", first_name: "Éva", email: forbidden }, { id: "a", email: forbidden }],
    properties: [{ id: "p", name: "Villa", owner_id: "o" }, { id: "foreign", name: forbidden, owner_id: "x" }],
    housing: [{ id: 7, nom_logement: "Maison B" }],
    housing_collaborations: [{ ...participants, concierge_profile_id: "b", housing_id: 7 }],
  };
  let writes = 0;
  const selects = new Map<string, string[]>();
  const db = { from(table: string) {
    let rows = tables[table];
    let columns: string[] = [];
    let patch: Row = {};
    let limit = Infinity;
    return {
      select(value: string) {
        columns = value.split(",").map(key => key.trim());
        selects.set(table, columns);
        return this;
      },
      eq(key: string, value: string) { rows = rows.filter(row => row[key] === value); return this; },
      in(key: string, values: unknown[]) { rows = rows.filter(row => values.includes(row[key])); return this; },
      or(filter: string) {
        const id = filter.split(".eq.")[1].split(",")[0];
        rows = rows.filter(row => row.id === id || (!legacy && row.reservation_id === id) ||
          (row.metadata as Row).reservation_workflow_id === id || (row.metadata as Row).reservation_id === id);
        return this;
      },
      update(values: Row) { patch = values; return this; },
      insert() { return { error: null }; },
      maybeSingle() { return { data: rows[0] ?? null, error: null }; },
      single() {
        if (rows.length !== 1) throw Error("Unexpected update");
        writes++;
        Object.assign(rows[0], patch);
        return { data: rows[0], error: null };
      },
      order(key: string, { ascending }: { ascending: boolean }) {
        rows = [...rows].sort((a, b) => String(a[key]).localeCompare(String(b[key])) * (ascending ? 1 : -1));
        return this;
      },
      limit(size: number) { limit = size; return this; },
      then(resolve: (result: unknown) => void) {
        if (legacy && table === "missions" && columns.includes("reservation_id")) {
          return resolve({ error: { code: "42703", message: "missing reservation_id" } });
        }
        const data = rows.slice(0, limit).map(row => Object.fromEntries(columns.map(k => [k, row[k]])));
        resolve({ data, error: null });
      },
    };
  } };
  const modules: Record<string, unknown> = {
    "@/app/lib/travelerStayCenter": center,
    "@/app/lib/travelerStaySupabase": adapter,
    "next/server": { NextResponse: { json: Response.json } },
    "@/app/api/_shared/reservations": reservations,
    "@/app/lib/listingReferences": listings,
    "@/app/api/_shared/untypedSupabase": { asLooseSupabaseClient: (value: unknown) => value },
    "@/app/lib/dbServer": { db },
    "@/server/auth/roleGuards": { requireApiRole: async (_req: Request, roles: Set<string>) =>
      roles.has(role) ? { ok: true, auth: { role, userId } }
        : { ok: false, response: Response.json({}, { status: role ? 403 : 401 }) } },
  };
  const handlers: Record<string, (req: Request) => Promise<Response>> = {};
  new Function("exports", "require", outputText)(handlers, (name: string) => modules[name]);
  const method = stayId ? "PATCH" : "GET";
  const response = await handlers[method](new Request("http://localhost/api/concierge/stays" + params, {
    method, body: stayId ? JSON.stringify({ stay_id: stayId, action: "mark_access_ready", access_code: forbidden }) : undefined,
  }));
  const json = await response.json();
  const raw = JSON.stringify(json);
  assert.ok(!raw.includes(forbidden));
  assert.doesNotMatch(raw, /"accessCode"|"access_code"|"access_instructions"|"metadata"|"notes"|"email"|"phone"|"amount"/);
  for (const columns of selects.values()) assert.ok(!columns.includes("*"));
  if (response.status >= 400) assert.equal(writes, 0);
  if (response.status === 401 || response.status === 403) assert.equal(selects.size, 0);
  const find = (id: string) => json.stays.find((item: { id: string }) => item.id === id);
  return { status: response.status, json, raw, find, writes };
}

test("STAY-01 conciergeries autorisées", async () => {
  for (const role of ["concierge", "concierge_pro"]) {
    assert.equal((await call("a", "", role)).status, 200);
    assert.equal((await call("a", "r", role)).writes, 1);
  }
});
test("STAY-02 rôle extérieur refusé", async () => {
  for (const id of ["", "r", "history"]) assert.equal((await call("o", id, "owner")).status, 403);
});
test("STAY-03 session absente", async () => {
  for (const id of ["", "r"]) assert.equal((await call("", id, "")).status, 401);
});
test("STAY-04 isolation des deux conciergeries et refus des écritures croisées", async () => {
  assert.doesNotMatch((await call()).raw, /Maison B|Tenant B|wrong-owner/);
  const b = await call("b");
  assert.equal(b.find("other").propertyLabel, "Maison B");
  assert.doesNotMatch(b.raw, /Studio|Villa/);
  for (const id of ["other", "b-only"]) assert.equal((await call("a", id)).status, 404);
  assert.deepEqual((await call("x")).json.stays, []);
});
test("STAY-05 accès prêt sans restitution du code", async () => {
  const { json } = await call("a", "r");
  assert.equal(json.stay.accessInstructionsReady, true);
  assert.equal(json.stay.accessCode, undefined);
  assert.deepEqual(Object.keys(json.reservation).sort(), [
    "adults_count", "children_count", "guest_count", "id", "infants_count", "pets_count", "status",
  ]);
});
test("STAY-06 aucun secret indirect dans la préparation", async () => {
  const { find } = await call();
  assert.equal(find("r").accessInstructionsReady, true);
  assert.equal(find("r").preparationOverride, true);
  assert.equal(find("history").accessInstructionsReady, true);
});
test("STAY-07 notes privées absentes", async () => {
  for (const id of ["", "r", "history"]) assert.doesNotMatch((await call("a", id)).raw, /owner_notes|concierge_notes|guest_notes/);
});
test("STAY-08 métadonnées et demandes libres exclues", async () => {
  assert.doesNotMatch((await call()).raw, /specialRequests|nested|password|guest_baby/);
});
test("STAY-09 missions historiques et repli sans colonne reservation_id", async () => {
  for (const legacy of [false, true]) {
    const { find } = await call("a", "", "concierge", legacy);
    assert.equal(find("history").primaryTraveler.displayName, "Luc");
    assert.equal(find("solo").primaryTraveler.displayName, "Lou");
    const { json } = await call("a", "history", "concierge", legacy);
    assert.equal(json.stay.id, "history");
    assert.deepEqual(json.updated_missions, [{ id: "old", status: "scheduled" }]);
  }
});
test("STAY-10 profils, incidents et missions imbriqués", async () => {
  const { find } = await call();
  assert.deepEqual(find("r").primaryTraveler, { displayName: "Léa Test", previousStays: 2 });
  assert.equal(find("history").incidents[0].id, "old");
  assert.equal(find("history").missions[0].step, null);
  assert.equal(find("history").status, "to_prepare");
});
test("STAY-11 données de recherche et préparation du Centre voyageurs", async () => {
  const stay = (await call()).find("r");
  assert.equal(stay.ownerName, "Éva");
  assert.equal(stay.channel, "Direct");
  assert.equal(stay.propertyLabel, "Villa");
  assert.equal(stay.checkIn, base.check_in_at);
  assert.equal(stay.checkOut, base.check_out_at);
  assert.equal(stay.messagesCount, 3);
  assert.equal(stay.cleaningDone, true);
});
test("STAY-12 aucun total partiel ni déduction à partir de guest_baby", async () => {
  const { find } = await call();
  for (const [id, total, infants] of [["early", 4, 2], ["zero", null, 0], ["r", null, null],
    ["history", null, null], ["solo", 5, 2]] as const) {
    assert.equal(find(id).guestCount, total);
    assert.equal(find(id).infantCount, infants);
  }
  assert.equal(find("history").adultCount, 3);
  assert.equal(find("history").childCount, 0);
  assert.equal(find("zero").childCount, null);
  assert.equal((await call("a", "r")).json.reservation.infants_count, null);
});
test("STAY-13 administration soumise aux mêmes projections", async () => {
  for (const role of ["admin", "super_admin"]) {
    const { find, raw } = await call("admin", "", role);
    assert.ok(find("r") && find("other"));
    assert.doesNotMatch(raw, /wrong-owner/);
    for (const id of ["r", "history"]) assert.equal((await call("admin", id, role)).status, 200);
  }
});
test("STAY-14 tri, limites, filtre d’incidents et statut opérationnel", async () => {
  const { json, find } = await call();
  assert.equal(json.stays[0].id, "early");
  assert.equal(json.dashboard.total, json.stays.length);
  assert.equal(center.buildTravelerStay(find("history")).status, "incident_open");
  assert.equal(center.buildTravelerStay(find("r")).status, "ready_for_arrival");
  const limited = await call("a", "", "concierge", false, "?limit=1");
  assert.equal(limited.json.stays[0].id, "early");
  assert.equal(limited.find("zero"), undefined);
});

test("STAY-15 arrivée et départ : heures absentes, minuit explicite et horaires ordinaires restent distincts", async () => {
  const cases = [
    ["sans-heures", null, null],
    ["minuit", "00:00", "00:00"],
    ["ordinaires", "16:30", "10:15"],
    ["arrivee-seule", "00:00", null],
    ["depart-seul", null, "10:15"],
    ["invalide", forbidden, forbidden],
  ] as const;
  const rows = cases.map(([id, arrival, departure]) => ({
    ...base, id, check_in_at: "2026-12-24T23:00:00.000Z", check_out_at: "2026-12-26T23:00:00.000Z",
    arrival_time_window: arrival, departure_time_window: departure,
    metadata: { ...base.metadata, arrival_time: "23:59", departure_time: "23:58" },
  }));
  const { find } = await call("a", "", "concierge", false, "", rows);
  for (const [id, arrival, departure] of cases) {
    const stay = find(id);
    assert.equal(stay.arrivalTimeWindow, arrival === forbidden ? null : arrival);
    assert.equal(stay.departureTimeWindow, departure === forbidden ? null : departure);
    assert.equal(stay.checkIn, "2026-12-24T23:00:00.000Z");
    assert.equal(stay.checkOut, "2026-12-26T23:00:00.000Z");
  }
});
