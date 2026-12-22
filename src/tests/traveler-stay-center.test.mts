import assert from "node:assert/strict";
import test from "node:test";
import {
  buildStayPreparation,
  buildTravelerStay,
  buildTravelerStayDashboard,
  normalizeTravelerStayStatus,
  normalizeExplicitStayTime,
  formatTravelerGuestComposition,
} from "../app/lib/travelerStayCenter.ts";

const NOW = new Date("2026-07-12T10:00:00.000Z");

test("l’heure explicite distingue absence, minuit et heure ordinaire sans inférer l’horodatage", () => {
  for (const value of [undefined, null, "", "  ", "2026-12-25T00:00:00Z", "24:00", "16:75", true]) {
    assert.equal(normalizeExplicitStayTime(value), null);
  }
  assert.equal(normalizeExplicitStayTime("00:00"), "00:00");
  assert.equal(normalizeExplicitStayTime("16:30"), "16:30");
  assert.equal(normalizeExplicitStayTime("10:15:00"), "10:15");
});

test("la composition voyageurs distingue le détail connu du simple total", () => {
  assert.equal(formatTravelerGuestComposition({ adultCount: 2, guestCount: 2 }), "2 adultes");
  assert.equal(formatTravelerGuestComposition({ adultCount: 2, childCount: 1, infantCount: 2 }), "2 adultes, 1 enfant, 2 bébés");
  assert.equal(formatTravelerGuestComposition({ adultCount: 1, childCount: 0, infantCount: 0 }), "1 adulte");
  assert.equal(formatTravelerGuestComposition({ guestCount: 1 }), "1 voyageur");
  assert.equal(formatTravelerGuestComposition({ guestCount: 4 }), "4 voyageurs");
  assert.equal(formatTravelerGuestComposition({}), "Effectif à confirmer");
});

test("normalizes traveler stay statuses from external values", () => {
  assert.equal(normalizeTravelerStayStatus("ready"), "ready_for_arrival");
  assert.equal(normalizeTravelerStayStatus("completed"), "closed");
  assert.equal(normalizeTravelerStayStatus("incident-open"), "incident_open");
  assert.equal(normalizeTravelerStayStatus("unknown"), "to_prepare");
});

test("blocks ready arrival when critical préparation data is missing", () => {
  const préparation = buildStayPreparation({
    id: "stay-1",
    propertyLabel: "Villa Corail",
    primaryTraveler: { displayName: "Nadia M." },
    checkIn: "2026-07-12T15:00:00.000Z",
    checkOut: "2026-07-15T10:00:00.000Z",
    babyBedRequested: true,
    babyBedConfirmed: false,
  });

  assert.equal(préparation.canMarkReady, false);
  assert.equal(préparation.overrideRequired, true);
  assert.ok(préparation.criticalBlockers.includes("Horaire d'arrivée"));
  assert.ok(préparation.criticalBlockers.includes("Accès prêt"));
  assert.ok(préparation.criticalBlockers.includes("Ménage terminé"));
  assert.ok(préparation.criticalBlockers.includes("Demandes spéciales"));
});

test("allows traced override while keeping blockers visible", () => {
  const préparation = buildStayPreparation({
    id: "stay-2",
    propertyLabel: "Studio Port",
    primaryTraveler: { displayName: "Marc B." },
    checkIn: "2026-07-12T15:00:00.000Z",
    checkOut: "2026-07-14T10:00:00.000Z",
    preparationOverride: true,
    preparationOverrideReason: "Voyageur déjà informé, code envoyé par téléphone.",
  });

  assert.equal(préparation.canMarkReady, true);
  assert.equal(préparation.overrideRequired, false);
  assert.ok(préparation.criticalBlockers.length > 0);
});

test("builds dashboard counters for arrivals, departures and incidents", () => {
  const dashboard = buildTravelerStayDashboard(
    [
      {
        id: "arrival",
        checkIn: "2026-07-12T15:00:00.000Z",
        checkOut: "2026-07-16T10:00:00.000Z",
        primaryTraveler: { displayName: "Ariane" },
      },
      {
        id: "departure",
        checkIn: "2026-07-09T15:00:00.000Z",
        checkOut: "2026-07-12T10:00:00.000Z",
        primaryTraveler: { displayName: "Sami" },
      },
      {
        id: "incident",
        checkIn: "2026-07-11T15:00:00.000Z",
        checkOut: "2026-07-14T10:00:00.000Z",
        primaryTraveler: { displayName: "Lea" },
        incidents: [{ id: "inc-1", title: "Serrure bloquee", status: "open" }],
      },
    ],
    NOW,
  );

  assert.equal(dashboard.total, 3);
  assert.equal(dashboard.arrivalsToday, 1);
  assert.equal(dashboard.departuresToday, 1);
  assert.equal(dashboard.inProgress, 2);
  assert.equal(dashboard.incidentsOpen, 1);
});

test("keeps traveler profile operational and avoids scoring fields", () => {
  const stay = buildTravelerStay(
    {
      id: "stay-privacy",
      primaryTraveler: { displayName: "Voyageur RGPD", previousStays: 2, notes: "Préfère une arrivée autonome." },
      checkIn: "2026-07-20T15:00:00.000Z",
      checkOut: "2026-07-23T10:00:00.000Z",
    },
    NOW,
  );

  assert.equal(stay.primaryTraveler.displayName, "Voyageur RGPD");
  assert.equal("score" in stay.primaryTraveler, false);
  assert.equal("sensitiveCategory" in stay.primaryTraveler, false);
});




