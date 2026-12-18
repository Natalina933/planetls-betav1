import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import * as reservations from "../app/api/_shared/reservations.ts";
import * as listings from "../app/lib/listingReferences.ts";

const source = readFileSync(new URL("../app/api/concierge/reservations/route.ts", import.meta.url), "utf8");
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
    guest_infants: 1, baby_bed_requested: true, linen_ready: false, keys_available: { password: forbidden },
    special_requests: [forbidden], nested: { password: forbidden }, preparation_override_reason: forbidden,
  },
};
const mission = {
  ...participants, id: "m", reservation_id: "r", status: "completed", priority: "urgent",
  scheduled_start: "2030-06-02", title: forbidden, description: forbidden, amount: 98765, currency: "EUR",
  metadata: { reservation_workflow: true, reservation_step: "cleaning", access_code: forbidden },
};
type Row = Record<string, unknown>;
async function list(role = "concierge", userId = "a", params = "", legacy = false) {
  const tables: Record<string, Row[]> = {
    reservations: [
      base,
      { ...base, id: "other", concierge_profile_id: "b", property_id: null, metadata: { housing_id: 7 } },
      { ...base, id: "early", check_in_at: "2030-05-01", guest_count: 4, infants_count: 2,
        property_id: "foreign", metadata: { housing_id: 7 } },
      { ...base, id: "zero", infants_count: 0, children_count: null, guest_count: null, check_in_at: "2030-07-01" },
    ],
    missions: [
      { ...mission, metadata: { ...mission.metadata, reservation_workflow_id: "r" } },
      { ...mission, id: "wrong-tenant", concierge_profile_id: "b" },
      { ...mission, id: "wrong-owner", owner_profile_id: "someone" },
      { ...mission, id: "unrelated", metadata: { reservation_workflow: false } },
    ],
    profiles: [{ id: "o", first_name: "Éva", email: forbidden }, { id: "a", email: forbidden }],
    properties: [{ id: "p", name: "Villa", owner_id: "o" }, { id: "foreign", name: forbidden, owner_id: "x" }],
    housing: [{ id: 7, nom_logement: "Maison B" }],
    housing_collaborations: [{ ...participants, concierge_profile_id: "b", housing_id: 7 }],
  };
  const selects = new Map<string, string[]>();
  const db = { from(table: string) {
    let rows = tables[table];
    let columns: string[] = [];
    let limit = Infinity;
    return {
      select(value: string) {
        columns = value.split(",").map(key => key.trim());
        selects.set(table, columns);
        return this;
      },
      eq(key: string, value: string) { rows = rows.filter(row => row[key] === value); return this; },
      in(key: string, values: unknown[]) { rows = rows.filter(row => values.includes(row[key])); return this; },
      contains(key: string, subset: Row) {
        rows = rows.filter(row => Object.entries(subset).every(([k, v]) => (row[key] as Row)[k] === v));
        return this;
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
  const response = await handlers.GET(new Request("http://localhost/api/concierge/reservations" + params));
  const json = await response.json();
  const raw = JSON.stringify(json);
  assert.ok(!raw.includes(forbidden));
  for (const columns of selects.values()) assert.ok(!columns.includes("*"));
  if (response.status === 200) assert.ok(Array.isArray(json.workflows));
  else assert.equal(selects.size, 0);
  return { status: response.status, rows: json.workflows, raw, selects };
}

test("LIST-01 accès concierge et concierge pro", async () => {
  for (const role of ["concierge", "concierge_pro"]) {
    const { status, rows } = await list(role);
    assert.equal(status, 200);
    assert.equal(rows.length, 3);
  }
});
test("LIST-02 rôles extérieurs refusés avant lecture", async () => {
  for (const role of ["owner", "artisan"]) assert.equal((await list(role)).status, 403);
});
test("LIST-03 sans session", async () => {
  assert.equal((await list("")).status, 401);
});
test("LIST-04 isolation des réservations, logements et missions", async () => {
  const a = await list("concierge", "a", "?concierge_profile_id=b");
  assert.doesNotMatch(a.raw, /other|Maison B|wrong-tenant|wrong-owner/);
  assert.equal(a.rows[0].reservation.property_id, null);
  const b = await list("concierge", "b");
  assert.equal(b.rows.length, 1);
  assert.equal(b.rows[0].id, "other");
  assert.equal(b.rows[0].reservation.property_label, "Maison B");
  assert.deepEqual((await list("concierge", "outside")).rows, []);
});
test("LIST-05 codes et consignes exclus", async () => {
  const { raw, selects } = await list();
  assert.ok(!selects.get("reservations")?.includes("access_instructions"));
  assert.doesNotMatch(raw, /"access_instructions"|"accessCode"|"access_code"|"password"/);
});
test("LIST-06 notes privées exclues de la sélection et de la réponse", async () => {
  const { raw, selects } = await list();
  assert.doesNotMatch(raw + selects.get("reservations")?.join(), /owner_notes|concierge_notes|guest_notes/);
});
test("LIST-07 seuls les indicateurs typés sont conservés", async () => {
  const { rows } = await list();
  assert.deepEqual(rows[1].reservation.metadata, { baby_bed_requested: true, linen_ready: false });
  assert.equal(rows[1].stay.babyBedRequested, true);
});
test("LIST-08 missions, incidents et profils filtrés y compris en mode historique", async () => {
  for (const legacy of [false, true]) {
    const { raw, rows, selects } = await list("concierge", "a", "", legacy);
    assert.doesNotMatch(raw, /98765|currency|description|email|phone|unrelated/);
    assert.doesNotMatch(selects.get("missions")!.join(), /amount|currency|description|title/);
    assert.equal(rows[1].stay.incidents[0].id, "m");
    assert.equal(rows[1].stay.cleaningDone, true);
    assert.deepEqual(rows[1].missions[0].metadata, { reservation_step: "cleaning", incident_open: false });
  }
});
test("LIST-09 identité minimale, référence, plateforme, dates et statut", async () => {
  const { reservation, stay, status } = (await list()).rows[1];
  assert.equal(reservation.property_label, "Villa");
  assert.equal(reservation.owner_name, "Éva");
  assert.equal(reservation.external_reference, "REF-1");
  assert.equal(stay.channel, "Direct");
  assert.equal(status, "shared");
  assert.equal(stay.checkIn, base.check_in_at);
  assert.equal(stay.checkOut, base.check_out_at);
  assert.deepEqual(stay.primaryTraveler, { displayName: "Léa Test" });
});
test("LIST-10 effectifs exacts, zéro et inconnus sans déduction de sous-total", async () => {
  const { rows } = await list();
  for (const [index, total, infants, children] of [[0, 4, 2, 0], [1, null, null, 0], [2, null, 0, null]] as const) {
    const { reservation, stay } = rows[index];
    assert.equal(reservation.infants_count, infants);
    assert.equal(stay.infantCount, infants);
    assert.equal(stay.childCount, children);
    assert.equal(reservation.guest_count, total);
    assert.equal(stay.guestCount, total);
    assert.equal(stay.adultCount, 2);
    assert.equal(stay.petCount, 0);
  }
});
test("LIST-11 tri ascendant, limites et absence de filtre de recherche serveur", async () => {
  for (const [params, count] of [["?limit=0", 1], ["?limit=2", 2], ["?limit=x&q=absent", 3]] as const) {
    const { rows } = await list("concierge", "a", params);
    assert.deepEqual(rows.map((item: { id: string }) => item.id), ["early", "r", "zero"].slice(0, count));
  }
});
test("LIST-12 lecture administrative sans privilège sur les secrets", async () => {
  for (const role of ["admin", "super_admin"]) {
    const { rows, raw } = await list(role, "admin");
    assert.equal(rows.length, 4);
    assert.doesNotMatch(raw, /wrong-tenant|wrong-owner|owner_notes|concierge_notes|access_code|amount|email/);
  }
});
