import assert from "node:assert/strict";
import test from "node:test";
import {
  mergeDuplicateTravelerStays,
  missionLooksLikeTravelerStay,
  missionToTravelerStay,
  workflowToTravelerStay,
  workflowsAndMissionsToTravelerStays,
} from "../app/lib/travelerStaySupabase.ts";

test("les horaires explicites historiques restent distincts des dates, y compris après fusion", () => {
  const mission = { id: "mission-horaires", scheduled_start: "2026-12-25T00:00:00Z", scheduled_end: "2026-12-27T00:00:00Z",
    metadata: { reservation_workflow: true, reservation_workflow_id: "stay-horaires", arrival_time: "00:00", departure_time: "10:15" } };
  const legacy = missionToTravelerStay(mission);
  assert.equal(legacy.arrivalTimeWindow, "00:00");
  assert.equal(legacy.departureTimeWindow, "10:15");
  const workflow = workflowToTravelerStay({ id: "stay-horaires", reservation: {
    arrival_time_window: null, departure_time_window: "00:00",
  }, missions: [mission] });
  const [merged] = mergeDuplicateTravelerStays([workflow, legacy]);
  assert.equal(merged.arrivalTimeWindow, null);
  assert.equal(merged.departureTimeWindow, "00:00");
  const unknown = missionToTravelerStay({ ...mission, metadata: { reservation_workflow: true } });
  assert.equal(unknown.arrivalTimeWindow, null);
  assert.equal(unknown.departureTimeWindow, null);
});

test("maps reservation workflow metadata to traveler stay input", () => {
  const stay = workflowToTravelerStay({
    id: "reservation-1",
    reservation: {
      property_label: "Appartement Plage",
      guest_name: "Nora V.",
      check_in: "2026-07-12T15:00:00.000Z",
      check_out: "2026-07-15T10:00:00.000Z",
    },
    missions: [
      {
        id: "mission-cleaning",
        title: "Ménage avant arrivée",
        status: "completed",
        scheduled_start: "2026-07-12T10:00:00.000Z",
        metadata: {
          reservation_step: "cleaning",
          guest_count: 3,
          booking_source: "Direct",
          linen_ready: true,
          consumables_ready: true,
        },
      },
    ],
  });

  assert.equal(stay.id, "reservation-1");
  assert.equal(stay.propertyLabel, "Appartement Plage");
  assert.equal(stay.primaryTraveler?.displayName, "Nora V.");
  assert.equal(stay.guestCount, 3);
  assert.equal(stay.cleaningDone, true);
  assert.equal(stay.channel, "Direct");
});

test("priorise les colonnes numériques et conserve les bébés, zéros et inconnus", () => {
  const exact = workflowToTravelerStay({
    id: "reservation-exact",
    reservation: {
      guest_count: 5,
      adults_count: 2,
      children_count: 1,
      infants_count: 2,
    },
  });
  assert.equal(exact.guestCount, 5);
  assert.equal(exact.adultCount, 2);
  assert.equal(exact.childCount, 1);
  assert.equal(exact.infantCount, 2);

  const totalOnly = workflowToTravelerStay({
    id: "reservation-total",
    reservation: { guest_count: 4 },
  });
  assert.equal(totalOnly.guestCount, 4);
  assert.equal(totalOnly.adultCount, null);
  assert.equal(totalOnly.childCount, null);

  const unknownInfants = workflowToTravelerStay({
    id: "reservation-unknown",
    reservation: { guest_count: 4, adults_count: 2, children_count: 1, infants_count: null },
  });
  assert.equal(unknownInfants.guestCount, 4);
  assert.equal(unknownInfants.adultCount, 2);
  assert.equal(unknownInfants.childCount, 1);
  assert.equal(unknownInfants.infantCount, null);

  const legacyPresence = workflowToTravelerStay({
    id: "reservation-legacy",
    missions: [{
      id: "mission-legacy",
      metadata: { guest_baby: true, guest_adults: 2, guest_children: 1 },
    }],
  });
  assert.equal(legacyPresence.guestCount, null);
  assert.equal(legacyPresence.infantCount, null);
  assert.equal(legacyPresence.adultCount, 2);
  assert.equal(legacyPresence.childCount, 1);

  const numericPriority = workflowToTravelerStay({
    id: "reservation-priority",
    reservation: { guest_count: 5, adults_count: 2, children_count: 1, infants_count: 2 },
    missions: [{
      id: "mission-priority",
      metadata: { guest_count: 99, guest_adults: 20, guest_children: 10, guest_infants: 5, guest_baby: false },
    }],
  });
  assert.equal(numericPriority.guestCount, 5);
  assert.equal(numericPriority.adultCount, 2);
  assert.equal(numericPriority.childCount, 1);
});

test("detects standalone traveler missions and keeps operational fields", () => {
  const mission = {
    id: "mission-stay",
    title: "Accueil voyageur",
    status: "scheduled",
    scheduled_start: "2026-07-12T15:00:00.000Z",
    scheduled_end: "2026-07-12T16:00:00.000Z",
    metadata: {
      mission_kind: "traveler_stay",
      traveler_name: "Sam K.",
      guest_phone: "+33600000000",
      check_in: "2026-07-12T15:00:00.000Z",
      check_out: "2026-07-18T10:00:00.000Z",
    },
  };

  assert.equal(missionLooksLikeTravelerStay(mission), true);
  const stay = missionToTravelerStay(mission);
  assert.equal(stay.primaryTraveler?.displayName, "Sam K.");
  assert.equal(stay.primaryTraveler?.phone, "+33600000000");
  assert.equal(stay.missions?.length, 1);
});

test("prefers canonical reservation_id over legacy workflow metadata when grouping stays", () => {
  const stays = workflowsAndMissionsToTravelerStays({
    workflows: [
      {
        id: "legacy-workflow-7",
        reservation: { id: "reservation-7", guest_name: "Lina", property_label: "Maison Océan" },
        missions: [
          {
            id: "m1",
            reservation_id: "reservation-7",
            title: "Check-in",
            metadata: { reservation_workflow_id: "legacy-workflow-7" },
          },
        ],
      },
    ],
    missions: [
      {
        id: "m2",
        reservation_id: "reservation-7",
        title: "Contrôle qualité",
        metadata: { reservation_workflow_id: "legacy-workflow-7", guest_name: "Lina" },
      },
    ],
  });

  assert.equal(stays.length, 1);
  assert.equal(stays[0]?.id, "reservation-7");
  assert.equal(stays[0]?.reservationId, "reservation-7");
});

test("une mission historique ne remplace ni les zéros ni les inconnues du séjour", () => {
  const [stay] = workflowsAndMissionsToTravelerStays({
    workflows: [{ id: "s", reservation: { guest_count: null, adults_count: 2, children_count: 0, infants_count: null } }],
    missions: [{ id: "m", reservation_id: "s", metadata: {
      guest_name: "Test", guest_count: 99, guest_adults: 3, guest_children: 4, guest_infants: 2, guest_baby: true,
    } }],
  });
  assert.deepEqual([stay.guestCount, stay.adultCount, stay.childCount, stay.infantCount], [null, 2, 0, null]);
  assert.equal(missionToTravelerStay({ id: "m", metadata: { guest_baby: true } }).infantCount, null);
  const [legacy] = workflowsAndMissionsToTravelerStays({
    workflows: [{ id: "old", reservation: {} }],
    missions: [{ id: "m", reservation_id: "old", metadata: { guest_name: "Test", guest_count: 4, guest_infants: 0 } }],
  });
  assert.deepEqual([legacy.guestCount, legacy.infantCount], [4, 0]);
});

test("deduplicates workflow and standalone mission stays", () => {
  const stays = workflowsAndMissionsToTravelerStays({
    workflows: [
      {
        id: "reservation-2",
        reservation: { guest_name: "Ines", property_label: "Loft Centre" },
        missions: [{ id: "m1", title: "Check-in", metadata: { reservation_workflow_id: "reservation-2" } }],
      },
    ],
    missions: [
      {
        id: "m2",
        title: "Contrôle qualité",
        metadata: { reservation_workflow_id: "reservation-2", guest_name: "Ines" },
      },
    ],
  });

  assert.equal(stays.length, 1);
  assert.equal(stays[0]?.missions?.length, 2);
});

test("merge keeps known traveler identity when duplicates are combined", () => {
  const merged = mergeDuplicateTravelerStays([
    { id: "stay", primaryTraveler: { displayName: "Voyageur à renseigner" }, missions: [] },
    { id: "stay", primaryTraveler: { displayName: "Claire" }, missions: [{ id: "m", title: "Check-in" }] },
  ]);

  assert.equal(merged.length, 1);
  assert.equal(merged[0]?.primaryTraveler?.displayName, "Claire");
  assert.equal(merged[0]?.missions?.length, 1);
});


