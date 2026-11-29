import assert from "node:assert/strict";
import test from "node:test";
import { getProviderInterventionHref } from "../app/dashboard/provider/interventionLinks.ts";
import {
  formatInterventionCount,
  getMonthDates,
  getPlanningState,
  getPlanningDateKey, parsePlanningDate, getWeekDates, movePlanningDate, getInterventionsForDate,
} from "../app/dashboard/provider/planning/presentation.ts";

test("le planning distingue chargement, échec, liste vide et données disponibles", () => {
  assert.equal(getPlanningState(undefined, false).status, "loading");
  assert.equal(getPlanningState(undefined, true).status, "error");
  assert.equal(getPlanningState(0, true).status, "error");
  assert.equal(getPlanningState(0, false).status, "empty");
  assert.equal(getPlanningState(1, false).status, "ready");
});

test("semaine : lundi, changement d’année et heures locales conservés", () => {
  const dates = getWeekDates(new Date(2027, 0, 3, 22));
  assert.deepEqual(dates.map(getPlanningDateKey), ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
  assert.equal(dates.every((date) => date.getHours() === 0), true);
  assert.equal(getPlanningDateKey(movePlanningDate(dates[0], "week", 1)), "2027-01-04");
});

test("navigation mensuelle : fin de mois, année bissextile et source inchangée", () => {
  const january = new Date(2026, 0, 31);
  assert.equal(getPlanningDateKey(movePlanningDate(january, "month", 1)), "2026-02-28");
  assert.equal(getPlanningDateKey(movePlanningDate(new Date(2028, 0, 31), "month", 1)), "2028-02-29");
  assert.equal(getPlanningDateKey(movePlanningDate(new Date(2026, 0, 15), "month", -1)), "2025-12-15");
  assert.equal(getPlanningDateKey(january), "2026-01-31");
});

test("sélection : validation stricte des dates sans conversion UTC", () => {
  assert.equal(getPlanningDateKey(parsePlanningDate("2028-02-29")!), "2028-02-29");
  for (const value of ["", "2026-02-29", "2026-13-01", "2026-11-31", "2026-1-2"]) assert.equal(parsePlanningDate(value), null);
});

test("les interventions couvrent chaque jour traversé, avec fin exclusive à minuit", () => {
  const items = [
    { id: "multi", scheduled_start: new Date(2026, 10, 28, 22).toISOString(), scheduled_end: new Date(2026, 11, 1).toISOString() },
    { id: "point", scheduled_start: new Date(2026, 10, 29, 9).toISOString(), scheduled_end: null },
    { id: "invalid", scheduled_start: "invalid", scheduled_end: null },
    { id: "reverse", scheduled_start: new Date(2026, 10, 29, 10).toISOString(), scheduled_end: new Date(2026, 10, 28).toISOString() },
  ];
  assert.deepEqual(getInterventionsForDate(items, new Date(2026, 10, 29)).map((item) => item.id), ["multi", "point", "reverse"]);
  assert.deepEqual(getInterventionsForDate(items, new Date(2026, 10, 30)).map((item) => item.id), ["multi"]);
  assert.deepEqual(getInterventionsForDate(items, new Date(2026, 11, 1)), []);
  assert.equal(items[0].id, "multi");
});

test("les compteurs accordent le libellé intervention", () => {
  assert.deepEqual([0, 1, 2].map(formatInterventionCount), [
    "0 intervention",
    "1 intervention",
    "2 interventions",
  ]);
});

test("les raccourcis ouvrent l’intervention sélectionnée à la liste", () => {
  const url = new URL(getProviderInterventionHref("id&autre#détail"), "https://example.test");
  assert.equal(url.pathname, "/dashboard/provider/interventions");
  assert.equal(url.searchParams.get("intervention"), "id&autre#détail");
  assert.equal(url.hash, "#liste-interventions");
});

test("la grille mensuelle inclut tous les jours des mois qui occupent six semaines", () => {
  const dates = getMonthDates(new Date(2026, 7, 15));
  assert.equal(dates.length, 42);
  assert.equal(dates[0].getDay(), 1);
  assert.deepEqual(
    dates.filter((date) => date.getMonth() === 7).map((date) => date.getDate()),
    Array.from({ length: 31 }, (_, index) => index + 1),
  );
  assert.equal(getMonthDates(new Date(2026, 10, 15)).length, 42);
  assert.equal(getMonthDates(new Date(2026, 1, 15)).length, 35);
});
