import assert from "node:assert/strict";
import test from "node:test";

import { parsePlanningText } from "../app/lib/planningTextParser.ts";

const fallbackYear = 2026;

test("texte vide ou composé uniquement d’en-têtes: aucune réservation détectée", () => {
  assert.deepEqual(parsePlanningText("", fallbackYear), []);
  assert.deepEqual(parsePlanningText("Airbnb\nPlanning des séjours", fallbackYear), []);
});

test("séjour simple: dates françaises, voyageurs, coordonnées et bloc source", () => {
  const raw = [
    "Alice Martin",
    "10 juillet au 14 juillet",
    "2 adultes",
    "1 enfant",
    "Téléphone : +33 6 12 34 56 78",
    "Email : alice@example.test",
  ].join("\n");
  const [stay] = parsePlanningText(`Airbnb\n${raw}`, fallbackYear);

  assert.deepEqual(stay, {
    id: "0-Alice Martin",
    raw,
    firstName: "Alice",
    lastName: "Martin",
    phone: "+33 6 12 34 56 78",
    email: "alice@example.test",
    adults: "2",
    children: "1",
    hasBaby: "no",
    arrivalDate: "2026-07-10",
    departureDate: "2026-07-14",
    issueFlag: "none",
    note: "",
  });
});

test("plusieurs séjours multilignes isolent les dates et coordonnées de chaque voyageur", () => {
  const stays = parsePlanningText([
    "Alice Martin",
    "Arrivée : 10 au 12 juillet",
    "Téléphone : 0600000001",
    "Email : alice@example.test",
    "Bob Durand",
    "Arrivée : 14 au 16 juillet",
    "Téléphone : 0600000002",
    "Email : bob@example.test",
  ].join("\n"), fallbackYear);

  assert.equal(stays.length, 2);
  assert.deepEqual(stays.map(({ firstName, lastName, phone, email, arrivalDate, departureDate }) => ({
    firstName, lastName, phone, email, arrivalDate, departureDate,
  })), [
    {
      firstName: "Alice",
      lastName: "Martin",
      phone: "0600000001",
      email: "alice@example.test",
      arrivalDate: "2026-07-10",
      departureDate: "2026-07-12",
    },
    {
      firstName: "Bob",
      lastName: "Durand",
      phone: "0600000002",
      email: "bob@example.test",
      arrivalDate: "2026-07-14",
      departureDate: "2026-07-16",
    },
  ]);
  assert.doesNotMatch(stays[0].raw, /Bob|bob@example\.test|0600000002/);
  assert.doesNotMatch(stays[1].raw, /Alice|alice@example\.test|0600000001/);
});

test("coordonnées absentes restent vides", () => {
  const [stay] = parsePlanningText("Claire Bernard\n5 août au 8 août", fallbackYear);

  assert.equal(stay.phone, "");
  assert.equal(stay.email, "");
  assert.equal(stay.arrivalDate, "2026-08-05");
  assert.equal(stay.departureDate, "2026-08-08");
});

test("adultes, enfants et présence d’un bébé explicitement mentionnés sont extraits", () => {
  const [stay] = parsePlanningText(
    "Nina Petit\n3 au 6 juillet\n3 adultes\n2 enfants\n1 bébé",
    fallbackYear,
  );

  assert.equal(stay.adults, "3");
  assert.equal(stay.children, "2");
  assert.equal(stay.hasBaby, "yes");
});

test("caractérisation historique à remplacer en 01C: année absente, ISO, changement d’année et dates impossibles", () => {
  const [missingYear] = parsePlanningText("Alice Martin\n10 au 12 juillet", fallbackYear);
  assert.equal(missingYear.arrivalDate, "2026-07-10");
  assert.equal(missingYear.departureDate, "2026-07-12");

  const [crossYear] = parsePlanningText("Alice Martin\n28 décembre au 3 janvier", fallbackYear);
  assert.equal(crossYear.arrivalDate, "2026-12-28");
  assert.equal(crossYear.departureDate, "2026-01-03");

  const [iso] = parsePlanningText("Alice Martin\n2026-07-10 au 2026-07-12", fallbackYear);
  assert.equal(iso.arrivalDate, "");
  assert.equal(iso.departureDate, "");

  const [impossible] = parsePlanningText("Alice Martin\n32 février au 35 février", fallbackYear);
  assert.equal(impossible.arrivalDate, "2026-02-32");
  assert.equal(impossible.departureDate, "2026-02-35");
});

test("caractérisation historique à remplacer en 01C: nombres de voyageurs absents sont supposés", () => {
  const [stay] = parsePlanningText("Alice Martin\n10 au 12 juillet", fallbackYear);

  assert.equal(stay.adults, "2");
  assert.equal(stay.children, "0");
  assert.equal(stay.hasBaby, "no");
});

test("caractérisation historique à remplacer en 01C: un bloc répété reste un second candidat", () => {
  const block = "Alice Martin\n10 au 12 juillet";
  const stays = parsePlanningText(`${block}\n${block}`, fallbackYear);

  assert.equal(stays.length, 2);
  assert.notEqual(stays[0].id, stays[1].id);
  assert.equal(stays[0].raw, block);
  assert.equal(stays[1].raw, block);
});

test("caractérisation historique à remplacer en 01C: texte libre court devient un candidat incomplet", () => {
  const stays = parsePlanningText("Bonjour, pouvez-vous m’aider ?", fallbackYear);

  assert.equal(stays.length, 1);
  assert.equal(stays[0].arrivalDate, "");
  assert.equal(stays[0].departureDate, "");
});
