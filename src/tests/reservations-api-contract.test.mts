import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import * as reservations from "../app/api/_shared/reservations.ts";
import * as listingReferences from "../app/lib/listingReferences.ts";
import * as parser from "../app/lib/planningTextParser.ts";
import * as authorization from "../app/api/_shared/continuousAuthorization.ts";
import * as needs from "../app/api/_shared/stayNeeds.ts";
import * as lifecycle from "../app/api/_shared/collaborationLifecycle.ts";
import { isUuidLike } from "../app/dashboard/owner/missions/missionPartnerUtils.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("owner list returns only permitted rows and list fields, including for administrative reads", async () => {
  const rows = ["owner-a", "owner-b"].map((owner) => ({
    id: owner, owner_profile_id: owner, concierge_profile_id: "concierge", property_id: null,
    traveler_first_name: "Alice", traveler_email: "private@example.test", traveler_phone: "0600000000",
    guest_count: owner === "owner-a" ? 5 : null,
    adults_count: owner === "owner-a" ? 2 : null,
    children_count: owner === "owner-a" ? 1 : null,
    infants_count: owner === "owner-a" ? 2 : null,
    owner_notes: "Brief de coordination", check_in_at: "2026-12-10", check_out_at: "2026-12-12",
    metadata: {
      housing_id: 42, requested_actions: ["checkin", { secret: "private" }],
      guest_baby: true, guest_infants: 99,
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
    "@/app/lib/planningTextParser": parser,
    "@/app/api/_shared/continuousAuthorization": authorization,
    "@/app/api/_shared/stayNeeds": needs,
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
    assert.equal(items[0].infants_count, ids[0] === "owner-a" ? 2 : null);
    assert.deepEqual(items[0].metadata, { housing_id: 42, guest_baby: true, requested_actions: ["checkin"] });
    assert.equal("guest_infants" in items[0].metadata, false);
  }

  identity = { role: "owner", userId: "owner-a" };
  const planning = await get(new Request(`${request.url}&view=planning`));
  const { reservations: items } = await planning.json();
  assert.deepEqual(items.map((row: { id: string }) => row.id), ["owner-a"]);
  assert.equal(items[0].owner_notes, "Brief de coordination");
  assert.equal(items[0].infants_count, 2);
  assert.doesNotMatch(JSON.stringify(items), /private|0600000000/);
});

test("formulaire propriétaire → payload → POST : quantités conservées et refus avant écriture", async (t) => {
  // Exécuter les fonctions pures du composant sans monter React ni charger les services du navigateur.
  const view = ts.createSourceFile("view.tsx", read("../app/dashboard/owner/_shared/OwnerReservationsView.tsx"),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const functions = ["buildDateTime", "cleanString", "uniqueStrings", "parsedStayToForm",
    "buildReservationPayload", "reconcileTravelerFormCounts"];
  const source = view.statements.filter(node =>
    (ts.isFunctionDeclaration(node) && functions.includes(node.name?.text ?? "")) ||
    (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText(view) === "initialForm")
  ).map(node => node.getText(view)).join("\n");
  const deps = { ...parser, isUuidLike, getCanonicalListingId: listingReferences.getCanonicalListingId };
  const ui = new Function(...Object.keys(deps), ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText + "return { initialForm, parsedStayToForm, buildReservationPayload, reconcileTravelerFormCounts };")(...Object.values(deps));
  const concierge = "00000000-0000-4000-8000-000000000001";
  const form = { ...ui.initialForm, propertyId: "42", collaborationId: "link", conciergeProfileId: concierge };
  const inserted: Record<string, unknown>[] = [];
  const db = { from(table: string) {
    return {
      select() { return this; }, eq() { return this; }, limit() { return this; },
      maybeSingle() { return { data: table === "housing_collaborations" ? {
        id: "link", housing_id: 42, owner_profile_id: "owner", concierge_profile_id: concierge, status: "active",
      } : null }; },
      insert(row: Record<string, unknown>) { assert.equal(table, "reservations"); inserted.push(row); return this; },
      single() { return { data: { id: "r", ...inserted.at(-1) } }; },
    };
  } };
  const modules: Record<string, unknown> = {
    "next/server": { NextResponse: { json: Response.json } },
    "@/app/api/_shared/reservations": reservations,
    "@/app/api/_shared/workflowEvents": { recordWorkflowEvent: async () => {} },
    "@/app/api/_shared/untypedSupabase": { asLooseSupabaseClient: () => db },
    "@/app/api/_shared/continuousAuthorization": authorization,
    "@/app/api/_shared/stayNeeds": needs,
    "@/app/api/_shared/collaborationLifecycle": lifecycle,
    "@/app/lib/dbServer": { db },
    "@/app/lib/listingReferences": listingReferences,
    "@/app/lib/planningTextParser": parser,
    "@/server/auth/roleGuards": { requireApiRole: async () => ({ ok: true, auth: { userId: "owner" } }) },
  };
  const handlers: Record<string, (req: Request) => Promise<Response>> = {};
  const route = ts.transpileModule(read("../app/api/owner/reservations/route.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  new Function("exports", "require", route.outputText)(handlers, (id: string) => modules[id]);
  const post = (body: object) => handlers.POST(new Request("http://localhost/api/owner/reservations", {
    method: "POST", body: JSON.stringify(body),
  }));
  const keys = ["guest_count", "adults_count", "children_count", "infants_count"];
  for (const [line, expected] of [
    ["2 adultes, 1 enfant, 2 bébés", [5, 2, 1, 2]],
    ["4 voyageurs", [4, null, null, null]],
    ["2 adultes, aucun enfant", [null, 2, 0, null]],
    ["bébé présent", [null, null, null, null]],
  ] as const) {
    const raw = "Alice Martin\n10 juillet 2027 au 12 juillet 2027\n" + line;
    const [stay] = parser.parsePlanningText(raw);
    assert.ok(parser.isParsedStayReady(stay));
    const payload = ui.buildReservationPayload(ui.parsedStayToForm(stay, form));
    assert.equal(payload.owner_notes, raw);
    assert.deepEqual(keys.map(key => payload[key]), expected);
    assert.equal((await post(payload)).status, 201);
    assert.deepEqual(keys.map(key => inserted.at(-1)?.[key]), expected);
  }
  const manual = ui.reconcileTravelerFormCounts({ ...form, arrivalDate: "2027-07-10", departureDate: "2027-07-12",
    adults: "2", children: "1", infants: "0" }, true);
  const payload = ui.buildReservationPayload(manual);
  assert.deepEqual(keys.map(key => payload[key]), [3, 2, 1, 0]);
  assert.equal((await post(payload)).status, 201);
  assert.equal(inserted.at(-1)?.infants_count, 0);
  for (const value of [-1, "1,5", 1.5, 2147483648, 4, false]) {
    assert.equal((await post({ ...payload, children_count: value })).status, 400);
  }
  assert.equal(inserted.length, 5);
  const context = {
    housing: { nom_logement: "Maison fictive" },
    quoteServiceLabels: ["Ménage du logement"],
    housingServiceLabels: ["Ménage du logement · Sur demande"],
    actionValues: ["cleaning", "cleaning", "linen"],
    missionBrief: "Ménage proposé sur demande, sans commande pour ce séjour.",
  };
  for (const [name, actions, expected] of [
    ["ménage proposé dans le devis et le logement mais non commandé", ["checkout"], ["checkout"]],
    ["ménage confirmé une seule fois avec les autres prestations confirmées", ["checkout", "cleaning", "cleaning", "groceries"], ["checkout", "cleaning", "groceries"]],
    ["accueil et départ confirmés ensemble", ["checkin", "checkout"], ["checkin", "checkout"]],
  ] as const) {
    await t.test(name, async () => {
      const note = "Les voyageurs apportent leur propre linge de lit.";
      const shared = ui.buildReservationPayload({ ...manual, actions: [...actions], notes: note }, context);
      assert.deepEqual(shared.metadata.requested_actions, [...expected]);
      assert.deepEqual(shared.metadata.source_quote_services, context.quoteServiceLabels);
      assert.deepEqual(shared.metadata.source_housing_services, context.housingServiceLabels);
      assert.ok(shared.owner_notes.includes(note));
      assert.equal((await post(shared)).status, 201);
      const stored = inserted.at(-1)!;
      assert.deepEqual((stored.metadata as Record<string, unknown>).requested_actions, [...expected]);
      assert.ok(String(stored.owner_notes).includes(note));
    });
  }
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
