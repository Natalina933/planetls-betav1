import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import * as reservations from "../app/api/_shared/reservations.ts";
import * as listingReferences from "../app/lib/listingReferences.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("owner list returns only permitted rows and list fields, including for administrative reads", async () => {
  const rows = ["owner-a", "owner-b"].map((owner) => ({
    id: owner, owner_profile_id: owner, concierge_profile_id: "concierge", property_id: null,
    traveler_first_name: "Alice", traveler_email: "private@example.test", traveler_phone: "0600000000",
    owner_notes: "Brief de coordination", check_in_at: "2026-12-10", check_out_at: "2026-12-12",
    metadata: {
      housing_id: 42, requested_actions: ["checkin", { secret: "private" }],
      guest_email: "private@example.test", guest_phone: "0600000000",
      traveler_operational_notes: "private", guest_notes: "private", access_code: "private",
      internal_notes: "private", integration_payload: { secret: "private" },
    },
  }));
  let identity: { role: string; userId: string | null };
  let reads = 0;
  const db = { from(table: string) {
    reads++;
    let data: Record<string, unknown>[] = table === "reservations" ? rows : [];
    let columns: string[];
    const query = {
      select(value: string) { columns = value.split(","); return query; },
      eq(key: string, value: unknown) { data = data.filter(row => row[key] === value); return query; },
      in() { return query; },
      order() { return query; },
      limit() { return query; },
      then(resolve: (result: unknown) => unknown) {
        const selected = columns.includes("*") ? data : data.map(row =>
          Object.fromEntries(columns.filter(column => column in row).map(column => [column, row[column]])));
        return Promise.resolve({ data: selected, error: null }).then(resolve);
      },
    };
    return query;
  } };
  const modules: Record<string, unknown> = {
    "next/server": { NextResponse: { json: Response.json } },
    "@/app/api/_shared/reservations": reservations,
    "@/app/api/_shared/workflowEvents": {},
    "@/app/api/_shared/untypedSupabase": { asLooseSupabaseClient: (value: unknown) => value },
    "@/app/lib/dbServer": { db },
    "@/app/lib/listingReferences": listingReferences,
    "@/app/api/_shared/collaborationLifecycle": {},
    "./apiAuth": { getApiAuthContext: async () => identity },
  };
  function load(path: string) {
    const exports: Record<string, unknown> = {};
    const { outputText } = ts.transpileModule(read(path), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    new Function("require", "exports", outputText)((id: string) => {
      assert.ok(id in modules, `Unexpected module ${id}`);
      return modules[id];
    }, exports);
    return exports;
  }
  modules["@/server/auth/roleGuards"] = load("../server/auth/roleGuards.ts");
  const get = load("../app/api/owner/reservations/route.ts").GET as (req: Request) => Promise<Response>;
  const request = new Request("http://localhost/api/owner/reservations?owner_profile_id=owner-b");

  for (const [role, userId, status] of [["owner", null, 401], ["concierge", "concierge", 403]] as const) {
    identity = { role, userId };
    assert.equal((await get(request)).status, status);
  }
  assert.equal(reads, 0);

  for (const [role, userId, ids] of [
    ["owner", "owner-a", ["owner-a"]],
    ["owner_pro", "owner-b", ["owner-b"]],
    ["admin", "admin", ["owner-a", "owner-b"]],
  ] as const) {
    identity = { role, userId };
    const response = await get(request);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    const body = await response.text();
    assert.doesNotMatch(body, /private|0600000000|"stay":/);
    const items = JSON.parse(body).reservations;
    assert.deepEqual(items.map((row: { id: string }) => row.id), ids);
    assert.equal("owner_notes" in items[0], false);
    assert.deepEqual(items[0].metadata, { housing_id: 42, requested_actions: ["checkin"] });
  }

  identity = { role: "owner", userId: "owner-a" };
  const planning = await get(new Request(`${request.url}&view=planning`));
  const { reservations: items } = await planning.json();
  assert.deepEqual(items.map((row: { id: string }) => row.id), ["owner-a"]);
  assert.equal(items[0].owner_notes, "Brief de coordination");
  assert.doesNotMatch(JSON.stringify(items), /private|0600000000/);
});

test("owner reservations API exposes list and create on the canonical table", () => {
  const route = read("../app/api/owner/reservations/route.ts");
  assert.match(route, /export async function GET/);
  assert.match(route, /export async function POST/);
  assert.match(route, /from\("reservations"\)/);
  assert.match(route, /from\("housing_collaborations"\)/);
  assert.match(route, /\.eq\("id", collaborationId\)/);
  assert.match(route, /collaboration\.owner_profile_id !== userId/);
  assert.match(route, /!collaborationLifecycle\(collaboration\)\.canCreateInterventions/);
  assert.match(route, /collaboration\.concierge_profile_id !== conciergeProfileId/);
  assert.match(route, /String\(collaboration\.housing_id\) !== requestedHousingId/);
  assert.match(route, /from\("services_contracts"\)/);
  assert.doesNotMatch(route, /from\("concierge_owner_matches"\)/);
  assert.match(route, /manual_owner/);
});

test("owner traveler stay creation sends an exact active collaboration", () => {
  const page = read("../app/dashboard/owner/_shared/OwnerReservationsView.tsx");
  const collaborationsRoute = read("../app/api/housing-collaborations/route.ts");

  assert.match(page, /\/api\/housing-collaborations\?status=active/);
  assert.match(page, /buildAssignmentOptionsFromCollaborations/);
  assert.match(page, /collaboration_id: context\?\.assignment\?\.collaborationId \|\| form\.collaborationId \|\| null/);
  assert.match(page, /option\.collaborationId === form\.collaborationId/);
  assert.match(collaborationsRoute, /statusParam = url\.searchParams\.get\("status"\)/);
  assert.match(collaborationsRoute, /\["active", "scheduled", "paused", "ended", "cancelled"\]\.includes\(statusParam\)/);
  assert.match(collaborationsRoute, /\.eq\("status", requestedStatus\)/);
  assert.match(collaborationsRoute, /\.filter\(row => row\.status === requestedStatus\)/);
});

test("reservation detail API exposes participant read and update", () => {
  const route = read("../app/api/reservations/[id]/route.ts");
  assert.match(route, /export async function GET/);
  assert.match(route, /export async function PATCH/);
  assert.match(route, /from\("reservations"\)/);
  assert.match(route, /reservation_id\.eq\.\$\{id\}/);
  assert.match(route, /from\("workflow_events"\)/);
  assert.match(route, /timeline:/);
  assert.match(route, /acknowledge/);
  assert.match(route, /cancel/);
});

test("concierge stays now reads canonical reservations before legacy missions", () => {
  const route = read("../app/api/concierge/stays/route.ts");
  const page = read("../app/dashboard/concierge/sejours/page.tsx");
  assert.match(route, /from\("reservations"\)/);
  assert.match(route, /reservation_id\.eq\.\$\{stayId\}/);
  assert.match(route, /reservationToTravelerStay/);
  assert.match(route, /mergeDuplicateTravelerStays/);
  assert.match(route, /workflowsAndMissionsToTravelerStays/);
  assert.match(page, /\/api\/reservations\/\$\{encodeURIComponent\(selectedStay\.id\)\}/);
  assert.match(page, /method: "PATCH"/);
  assert.match(page, /handleSaveCollaborativeBrief/);
  assert.match(page, /handleConciergeAction/);
});

test("concierge reservations list now uses canonical reservations as root object", () => {
  const route = read("../app/api/concierge/reservations/route.ts");
  assert.match(route, /from\("reservations"\)/);
  assert.match(route, /reservation_id: workflow\.reservation\.id/);
  assert.match(route, /ensureCanonicalReservation/);
  assert.match(route, /reservation_created/);
  assert.match(route, /reservationToTravelerStay/);
  assert.match(route, /getReservationMissionKey/);
});

test("provider interventions now carry an explicit reservation link when available", () => {
  const missionProviderRoute = read("../app/api/missions/[id]/provider-interventions/route.ts");
  const missionDetailRoute = read("../app/api/missions/[id]/route.ts");
  for (const route of [missionProviderRoute, missionDetailRoute]) {
    assert.match(route, /typeof mission\.reservation_id === "string"/);
    assert.match(route, /reservation_id\.eq\.\$\{reservationId\},metadata->>mission_id\.eq\.\$\{mission\.id\}/);
  }
});

test("workflow events API and writers support reservation_id", () => {
  const workflowRoute = read("../app/api/workflow-events/route.ts");
  const workflowHelper = read("../app/api/_shared/workflowEvents.ts");
  const invoiceRoute = read("../app/api/invoices/[id]/status/route.ts");
  const billingSyncRoute = read("../app/api/billing/invoices/[id]/sync/route.ts");
  const quoteStatusRoute = read("../app/api/quotes/[id]/status/route.ts");
  const ownerReservationsRoute = read("../app/api/owner/reservations/route.ts");
  const reservationDetailRoute = read("../app/api/reservations/[id]/route.ts");

  assert.match(workflowRoute, /reservationId/);
  assert.match(workflowRoute, /reservation_id/);
  assert.match(workflowHelper, /reservationId\?: string \| null/);
  assert.match(workflowHelper, /reservation_id: input\.reservationId \?\? null/);
  assert.match(ownerReservationsRoute, /reservation_created/);
  assert.match(reservationDetailRoute, /recordWorkflowEvent/);
  assert.match(invoiceRoute, /reservationId: await loadMissionReservationId/);
  assert.doesNotMatch(billingSyncRoute, /recordWorkflowEvent|loadMissionReservationId/);
  assert.match(quoteStatusRoute, /reservationId: await loadMissionReservationId/);
});

test("owner traveler missions page now reads and creates canonical reservations", () => {
  const page = read("../app/dashboard/owner/_shared/OwnerReservationsView.tsx");
  assert.match(page, /fetch\("\/api\/owner\/reservations"/);
  assert.match(page, /\/api\/reservations\/\$\{encodeURIComponent\(focusedMission\.id\)\}/);
  assert.match(page, /buildReservationPayload/);
  assert.match(page, /reservationToMissionRow/);
  assert.match(page, /patchFocusedReservation/);
  assert.match(page, /cancelFocusedReservation/);
});

test("owner planning page now reads canonical reservations", () => {
  const page = read("../app/dashboard/owner/planning/page.tsx");
  const list = read("../app/dashboard/owner/planning/OwnerPlanningList.tsx");
  assert.match(page, /fetch\("\/api\/owner\/reservations\?view=planning"/);
  assert.match(page, /mapReservationToPlanningItem/);
  assert.match(page, /concierge_notes/);
  assert.match(list, /item\.travelerName \|\| item\.propertyName/);
  assert.match(list, /item\.narrative/);
  assert.doesNotMatch(page, /\/api\/missions\?scope=owner/);
});
