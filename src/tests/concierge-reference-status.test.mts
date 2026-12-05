import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { createElement, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { getConciergeEventStatus } from "../app/dashboard/concierge/missionDisplay.ts";
import type Reference from "../app/dashboard/concierge/ConciergeReferenceDashboard";

const native = createRequire(import.meta.url);
const compiled = ts.transpileModule(readFileSync(new URL("../app/dashboard/concierge/ConciergeReferenceDashboard.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;
const exports = {} as { default: typeof Reference };
new Function("require", "exports", compiled)((name: string) => {
  if (name === "next/link") return function LinkStub({ href, children }: { href: string; children: ReactNode }) { return createElement("a", { href }, children); };
  if (name === "./missionDisplay") return { getConciergeEventStatus };
  if (name === "./planning/planningNavigation") return { TOUR_SECTION_ID: "tournee" };
  if (name === "./ConciergeRoutePreview") return () => null;
  if (name.endsWith(".module.scss")) return new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) });
  if (name === "@/components/ui") return {
    Card: ({ children }: { children: ReactNode }) => createElement("div", null, children),
    Badge: ({ children, variant }: { children: ReactNode; variant: string }) => createElement("span", { "data-variant": variant }, children),
  };
  return native(name);
}, exports);

type Props = ComponentProps<typeof Reference>;
const props: Props = {
  events: [], missionCount: 0, todayCompletedCount: 0, todayStayCount: 0, nextPlannedAt: null,
  toPlanCount: 0, toConfirmCount: 0, weekCompletedCount: 0, weekUpcomingCount: 0,
  pendingValidationCount: 0, unreadConversationCount: 0, urgentCount: 0, housingActionsCount: 0,
  priorityTitle: "Autre demande", priorityDetail: "Priorité distincte", priorityHref: "/dashboard/concierge/demandes?request=other", activityItems: [],
};
const event = (id: string, missionStatus: string | null, type: "mission" | "reminder" = "mission") => ({
  bookingId: id, title: id, start: new Date("2026-12-05T08:00:00Z"), end: new Date("2026-12-05T09:00:00Z"), missionStatus, type,
});
const render = (events: Props["events"]) => renderToStaticMarkup(createElement(exports.default, { ...props, events }));

test("Les statuts et l’étape active suivent la mission même après permutation des événements", () => {
  const planned = event("planned-id", "scheduled", "reminder");
  const active = event("active-id", "in_progress");
  for (const events of [[planned, active], [active, planned]]) {
    const html = render(events);
    assert.doesNotMatch(html, /En route|>Urgente<|>À venir</);
    const firstIsPlanned = events[0] === planned;
    assert.equal((html.match(/>Planifiée</g) ?? []).length, firstIsPlanned ? 3 : 2);
    assert.equal((html.match(/>En cours</g) ?? []).length, firstIsPlanned ? 2 : 3);
    assert.equal((html.match(/aria-current="step"/g) ?? []).length, 1);
    assert.match(html, /Intervention urgente/);
    assert.match(html, new RegExp(`href="/dashboard/concierge/missions/${events[0].bookingId}"`));
    assert.match(html, /href="\/dashboard\/concierge\/demandes\?request=other"/);
  }
});

test("Le rendu ne déduit aucun déplacement ou statut d’exécution d’une information absente", () => {
  const html = render([event("missing", null), event("unknown", "not-a-business-status")]);
  assert.equal((html.match(/>Statut non renseigné</g) ?? []).length, 3);
  assert.equal((html.match(/>Statut non reconnu</g) ?? []).length, 2);
  assert.doesNotMatch(html, /aria-current="step"|En route/);
  assert.match(render([]), /Aucune mission planifiée/);
  const noId = { ...event("without-id", "scheduled"), bookingId: undefined };
  assert.match(render([noId]), /href="\/dashboard\/concierge\/planning">Ouvrir la mission/);
});

test("Les libellés métier et alias existants restent réutilisés, sans nouvel état métier", () => {
  for (const [status, label] of [["planned", "Planifiée"], ["completed", "Terminée"], ["closed", "Clôturée"],
    ["canceled", "Annulée"], ["awaiting_owner_validation", "Validation propriétaire"], ["pending", "À qualifier"]]) {
    assert.equal(getConciergeEventStatus(status).label, label);
  }
});
