import assert from "node:assert/strict";
import test from "node:test";

import {
  getGuestCountPayload,
  getParsedStayFormValues,
  isParsedStayReady,
  parsePlanningText,
  refreshInferredAdults,
  validateGuestCounts,
  validateStayDateRange,
} from "../app/lib/planningTextParser.ts";

const fallbackYear = 2026;
const parseGuestLine = (line: string) =>
  parsePlanningText(`Alice Martin\n10 juillet 2027 au 12 juillet 2027\n${line}`, fallbackYear)[0];

test("texte vide ou composé uniquement d’en-têtes: aucune réservation détectée", () => {
  assert.deepEqual(parsePlanningText("", fallbackYear), []);
  assert.deepEqual(parsePlanningText("Airbnb\nPlanning des séjours", fallbackYear), []);
});

test("séjour simple: données détectées, bébé non mentionné inconnu, coordonnées et bloc source", () => {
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
    guestCount: "",
    guestCountStatus: "missing",
    adults: "2",
    adultsStatus: "explicit",
    children: "1",
    childrenStatus: "explicit",
    infants: "",
    infantsStatus: "missing",
    hasBaby: "",
    hasBabyStatus: "missing",
    guestCountsIssue: null,
    arrivalDate: "2026-07-10",
    arrivalDateStatus: "proposed",
    departureDate: "2026-07-14",
    departureDateStatus: "proposed",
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

test("caractérisation historique actualisée en 01C: année absente proposée et dates hors plage invalides", () => {
  const [missingYear] = parsePlanningText("Alice Martin\n10 au 12 juillet", fallbackYear);
  assert.equal(missingYear.arrivalDate, "2026-07-10");
  assert.equal(missingYear.departureDate, "2026-07-12");
  assert.equal(missingYear.arrivalDateStatus, "proposed");
  assert.equal(missingYear.departureDateStatus, "proposed");

  const [crossYear] = parsePlanningText("Alice Martin\n28 décembre au 3 janvier", fallbackYear);
  assert.equal(crossYear.arrivalDate, "2026-12-28");
  assert.equal(crossYear.departureDate, "2027-01-03");
  assert.equal(crossYear.arrivalDateStatus, "proposed");
  assert.equal(crossYear.departureDateStatus, "proposed");

  const [iso] = parsePlanningText("Alice Martin\n2026-07-10 au 2026-07-12", fallbackYear);
  assert.equal(iso.arrivalDate, "");
  assert.equal(iso.departureDate, "");

  const [impossible] = parsePlanningText("Alice Martin\n32 février au 35 février", fallbackYear);
  // Ne plus exposer des dates impossibles comme des dates ISO utilisables.
  assert.equal(impossible.arrivalDate, "");
  assert.equal(impossible.arrivalDateStatus, "invalid");
  assert.equal(impossible.departureDate, "");
  assert.equal(impossible.departureDateStatus, "invalid");
});

test("caractérisation historique actualisée en 01C: nombres de voyageurs absents restent inconnus", () => {
  const [stay] = parsePlanningText("Alice Martin\n10 au 12 juillet", fallbackYear);

  assert.equal(stay.adults, "");
  assert.equal(stay.adultsStatus, "missing");
  assert.equal(stay.children, "");
  assert.equal(stay.childrenStatus, "missing");
  assert.equal(stay.hasBaby, "");
  assert.equal(stay.hasBabyStatus, "missing");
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

test("adultes détectés explicitement ou déduits seulement avec des données suffisantes", () => {
  const [explicit] = parsePlanningText("Alice Martin\n2 adultes", fallbackYear);
  assert.equal(explicit.adults, "2");
  assert.equal(explicit.adultsStatus, "explicit");

  const [zero] = parsePlanningText("Alice Martin\n0 adulte", fallbackYear);
  assert.equal(zero.adults, "0");
  assert.equal(zero.adultsStatus, "explicit");

  const [invalid] = parsePlanningText("Alice Martin\nAdultes : inconnus", fallbackYear);
  assert.equal(invalid.adults, "");
  assert.equal(invalid.adultsStatus, "invalid");

  const [inferred] = parsePlanningText("Alice Martin\n4 voyageurs\n1 enfant\nSans bébé", fallbackYear);
  assert.equal(inferred.adults, "3");
  assert.equal(inferred.adultsStatus, "inferred");

  const [notInferable] = parsePlanningText("Alice Martin\n4 voyageurs", fallbackYear);
  assert.equal(notInferable.adults, "");
  assert.equal(notInferable.adultsStatus, "missing");
});

test("enfants absents et zéro enfant explicite restent distincts", () => {
  const [missing] = parsePlanningText("Alice Martin\n10 au 12 juillet", fallbackYear);
  const [zero] = parsePlanningText("Alice Martin\n0 enfant", fallbackYear);

  assert.equal(missing.children, "");
  assert.equal(missing.childrenStatus, "missing");
  assert.equal(zero.children, "0");
  assert.equal(zero.childrenStatus, "explicit");
});

test("présence, absence explicite et mention absente d’un bébé sont distinguées", () => {
  const [missing] = parsePlanningText("Alice Martin\n10 au 12 juillet", fallbackYear);
  const [absent] = parsePlanningText("Alice Martin\nSans bébé", fallbackYear);
  const [present] = parsePlanningText("Alice Martin\n1 bébé", fallbackYear);
  const [zero] = parsePlanningText("Alice Martin\n0 bébé", fallbackYear);

  assert.deepEqual(
    [missing.hasBaby, missing.hasBabyStatus, absent.hasBaby, absent.hasBabyStatus, present.hasBaby, present.hasBabyStatus, zero.hasBaby],
    ["", "missing", "no", "explicit", "yes", "explicit", "no"],
  );
});

test("année explicitement fournie détectée ; une année absente reste à confirmer", () => {
  const [explicitYear] = parsePlanningText("Alice Martin\n10 juillet 2027 au 12 juillet 2027", fallbackYear);

  assert.equal(explicitYear.arrivalDate, "2027-07-10");
  assert.equal(explicitYear.arrivalDateStatus, "explicit");
  assert.equal(explicitYear.departureDate, "2027-07-12");
  assert.equal(explicitYear.departureDateStatus, "explicit");
});

test("les coordonnées absentes et le texte source restent fidèles au bloc importé", () => {
  const raw = "Alice Martin\n10 au 12 juillet\n2 adultes";
  const [stay] = parsePlanningText(raw, fallbackYear);

  assert.equal(stay.raw, raw);
  assert.equal(stay.phone, "");
  assert.equal(stay.email, "");
});

test("la conversion vers le formulaire conserve les inconnues sans les remplacer par des valeurs par défaut", () => {
  const [stay] = parsePlanningText("Alice Martin\n10 au 12 juillet", fallbackYear);

  assert.deepEqual(getParsedStayFormValues(stay), {
    guestCount: "",
    guestCountStatus: "missing",
    adults: "",
    adultsStatus: "missing",
    children: "",
    childrenStatus: "missing",
    infants: "",
    infantsStatus: "missing",
    hasBaby: "",
    hasBabyStatus: "missing",
    guestCountsIssue: null,
    arrivalDate: "",
    departureDate: "",
  });

  assert.deepEqual(getGuestCountPayload({
    guestCount: "",
    adults: "",
    children: "",
    infants: "",
    hasBaby: "",
  }), {
    guestCount: null,
    adultsCount: null,
    childrenCount: null,
    infantsCount: null,
    babyPresence: null,
  });
  assert.deepEqual(getGuestCountPayload({
    guestCount: "",
    adults: "2",
    children: "0",
    infants: "0",
    hasBaby: "no",
  }), {
    guestCount: 2,
    adultsCount: 2,
    childrenCount: 0,
    infantsCount: 0,
    babyPresence: false,
  });
});

test("un candidat reste non envoyable tant qu’une date obligatoire est à confirmer", () => {
  const [proposed] = parsePlanningText("Alice Martin\n10 au 12 juillet\n2 adultes", fallbackYear);
  const [confirmed] = parsePlanningText("Alice Martin\n10 juillet 2027 au 12 juillet 2027\n2 adultes", fallbackYear);

  assert.equal(isParsedStayReady(proposed), false);
  assert.equal(confirmed.childrenStatus, "missing");
  assert.equal(confirmed.hasBabyStatus, "missing");
  assert.equal(isParsedStayReady(confirmed), true);
});

test("DATE-01 : du 10 au 15 juillet 2027 est valide", () => {
  const [stay] = parsePlanningText("Alice Martin\n10 au 15 juillet 2027", fallbackYear);

  assert.equal(stay.arrivalDate, "2027-07-10");
  assert.equal(stay.departureDate, "2027-07-15");
  assert.equal(validateStayDateRange(stay.arrivalDate, stay.departureDate).valid, true);
  assert.equal(isParsedStayReady(stay), true);
});

test("DATE-02 : le passage explicite du 28 décembre 2026 au 4 janvier 2027 est valide sans réécriture des années", () => {
  const [stay] = parsePlanningText("Alice Martin\n28 décembre 2026 au 4 janvier 2027", fallbackYear);
  const [nonChronologicalExplicitYears] = parsePlanningText(
    "Alice Martin\n28 décembre 2027 au 4 janvier 2027",
    fallbackYear,
  );

  assert.equal(stay.arrivalDate, "2026-12-28");
  assert.equal(stay.departureDate, "2027-01-04");
  assert.equal(validateStayDateRange(stay.arrivalDate, stay.departureDate).valid, true);
  assert.equal(nonChronologicalExplicitYears.arrivalDate, "2027-12-28");
  assert.equal(nonChronologicalExplicitYears.departureDate, "2027-01-04");
  assert.deepEqual(validateStayDateRange(
    nonChronologicalExplicitYears.arrivalDate,
    nonChronologicalExplicitYears.departureDate,
  ), { valid: false, reason: "chronology" });
});

test("DATE-03 : un passage décembre-janvier sans année propose deux années cohérentes à confirmer", () => {
  const [stay] = parsePlanningText("Alice Martin\n28 décembre au 4 janvier", fallbackYear);

  assert.equal(stay.arrivalDate, "2026-12-28");
  assert.equal(stay.departureDate, "2027-01-04");
  assert.equal(stay.arrivalDateStatus, "proposed");
  assert.equal(stay.departureDateStatus, "proposed");
  assert.equal(isParsedStayReady(stay), false);
});

test("DATE-04 : une année d’arrivée explicite propose l’année suivante pour le départ", () => {
  const [stay] = parsePlanningText("Alice Martin\n28 décembre 2026 au 4 janvier", fallbackYear);

  assert.equal(stay.arrivalDate, "2026-12-28");
  assert.equal(stay.arrivalDateStatus, "explicit");
  assert.equal(stay.departureDate, "2027-01-04");
  assert.equal(stay.departureDateStatus, "proposed");
  assert.equal(isParsedStayReady(stay), false);
});

test("DATE-05 : une année de départ explicite propose l’année précédente pour l’arrivée", () => {
  const [stay] = parsePlanningText("Alice Martin\n28 décembre au 4 janvier 2027", fallbackYear);

  assert.equal(stay.arrivalDate, "2026-12-28");
  assert.equal(stay.arrivalDateStatus, "proposed");
  assert.equal(stay.departureDate, "2027-01-04");
  assert.equal(stay.departureDateStatus, "explicit");
  assert.equal(isParsedStayReady(stay), false);
});

test("DATE-06 : le 31 février 2027 est invalide", () => {
  const [stay] = parsePlanningText("Alice Martin\n31 février 2027", fallbackYear);

  assert.equal(stay.arrivalDate, "");
  assert.equal(stay.arrivalDateStatus, "invalid");
  assert.deepEqual(validateStayDateRange("2027-02-31", "2027-03-01"), {
    valid: false,
    reason: "invalid",
  });
  assert.equal(isParsedStayReady(stay), false);
});

test("DATE-07 : le 29 février 2027 est invalide", () => {
  const [stay] = parsePlanningText("Alice Martin\n29 février 2027", fallbackYear);

  assert.equal(stay.arrivalDate, "");
  assert.equal(stay.arrivalDateStatus, "invalid");
  assert.deepEqual(validateStayDateRange("2027-02-29", "2027-03-01"), {
    valid: false,
    reason: "invalid",
  });
  assert.equal(isParsedStayReady(stay), false);
});

test("DATE-08 : le 29 février 2028 est valide dans une année bissextile", () => {
  const [stay] = parsePlanningText("Alice Martin\n28 février 2028 au 29 février 2028", fallbackYear);

  assert.equal(stay.arrivalDate, "2028-02-28");
  assert.equal(stay.departureDate, "2028-02-29");
  assert.equal(validateStayDateRange(stay.arrivalDate, stay.departureDate).valid, true);
  assert.equal(isParsedStayReady(stay), true);
});

test("DATE-09 : le 31 avril sans année est invalide", () => {
  const [stay] = parsePlanningText("Alice Martin\n31 avril", fallbackYear);

  assert.equal(stay.arrivalDate, "");
  assert.equal(stay.arrivalDateStatus, "invalid");
  assert.deepEqual(validateStayDateRange("2027-04-31", "2027-05-01"), {
    valid: false,
    reason: "invalid",
  });
  assert.equal(isParsedStayReady(stay), false);
});

test("DATE-10 : une arrivée le 20 après un départ le 15 juillet est rejetée", () => {
  const [stay] = parsePlanningText("Alice Martin\n20 au 15 juillet 2027", fallbackYear);

  assert.equal(stay.arrivalDate, "2027-07-20");
  assert.equal(stay.departureDate, "2027-07-15");
  assert.deepEqual(validateStayDateRange(stay.arrivalDate, stay.departureDate), {
    valid: false,
    reason: "chronology",
  });
  assert.equal(isParsedStayReady(stay), false);
});

test("DATE-11 : une arrivée et un départ identiques sont rejetés", () => {
  const [stay] = parsePlanningText("Alice Martin\n10 juillet 2027 au 10 juillet 2027", fallbackYear);

  assert.deepEqual(validateStayDateRange(stay.arrivalDate, stay.departureDate), {
    valid: false,
    reason: "chronology",
  });
  assert.equal(isParsedStayReady(stay), false);
});

test("DATE-12 : l’année absente reste une proposition et ne rend pas le séjour envoyable", () => {
  const [stay] = parsePlanningText("Alice Martin\n10 au 15 juillet", fallbackYear);

  assert.equal(stay.arrivalDate, "2026-07-10");
  assert.equal(stay.departureDate, "2026-07-15");
  assert.equal(stay.arrivalDateStatus, "proposed");
  assert.equal(stay.departureDateStatus, "proposed");
  assert.equal(isParsedStayReady(stay), false);
});

test("DATE-13 : une modification manuelle relance la validation et ne contourne pas le formulaire", () => {
  const [stay] = parsePlanningText("Alice Martin\n10 juillet 2027 au 15 juillet 2027", fallbackYear);
  const impossibleEdit = {
    ...stay,
    arrivalDate: "2027-02-31",
    arrivalDateStatus: "explicit" as const,
  };
  const reversedEdit = {
    ...stay,
    arrivalDate: "2027-07-16",
    arrivalDateStatus: "explicit" as const,
  };
  const validEdit = {
    ...stay,
    arrivalDate: "2027-07-11",
    arrivalDateStatus: "explicit" as const,
  };

  assert.deepEqual(validateStayDateRange(impossibleEdit.arrivalDate, impossibleEdit.departureDate), {
    valid: false,
    reason: "invalid",
  });
  assert.equal(isParsedStayReady(impossibleEdit), false);
  assert.deepEqual(getParsedStayFormValues(impossibleEdit).arrivalDate, "");
  assert.deepEqual(validateStayDateRange(reversedEdit.arrivalDate, reversedEdit.departureDate), {
    valid: false,
    reason: "chronology",
  });
  assert.equal(isParsedStayReady(reversedEdit), false);
  assert.equal(isParsedStayReady(validEdit), true);
});

test("DATE-14 : confirmer une année revalide les dates et ne contourne pas la chronologie", () => {
  const [stay] = parsePlanningText("Alice Martin\n28 décembre au 4 janvier", fallbackYear);
  const confirmed = {
    ...stay,
    arrivalDateStatus: "explicit" as const,
    departureDateStatus: "explicit" as const,
  };
  const confirmedButReversed = {
    ...confirmed,
    arrivalDate: "2027-01-04",
    departureDate: "2026-12-28",
  };

  assert.equal(isParsedStayReady(stay), false);
  assert.equal(isParsedStayReady(confirmed), true);
  assert.deepEqual(validateStayDateRange(
    confirmedButReversed.arrivalDate,
    confirmedButReversed.departureDate,
  ), { valid: false, reason: "chronology" });
  assert.equal(isParsedStayReady(confirmedButReversed), false);
});

test("DATE-15 : les dates proposées ou explicites restent isolées entre voyageurs", () => {
  const stays = parsePlanningText([
    "Alice Martin",
    "28 décembre au 4 janvier",
    "Bob Durand",
    "10 juillet 2028 au 15 juillet 2028",
  ].join("\n"), fallbackYear);

  assert.equal(stays.length, 2);
  assert.deepEqual(
    stays.map(({ firstName, arrivalDate, departureDate, arrivalDateStatus, departureDateStatus }) => ({
      firstName,
      arrivalDate,
      departureDate,
      arrivalDateStatus,
      departureDateStatus,
    })),
    [
      {
        firstName: "Alice",
        arrivalDate: "2026-12-28",
        departureDate: "2027-01-04",
        arrivalDateStatus: "proposed",
        departureDateStatus: "proposed",
      },
      {
        firstName: "Bob",
        arrivalDate: "2028-07-10",
        departureDate: "2028-07-15",
        arrivalDateStatus: "explicit",
        departureDateStatus: "explicit",
      },
    ],
  );
  assert.doesNotMatch(stays[0].raw, /Bob|2028/);
  assert.doesNotMatch(stays[1].raw, /Alice|2026|2027/);
});

test("GUEST-01 : conserve 2 adultes, 1 enfant et 2 bébés, total calculé à 5", () => {
  assert.equal(parseGuestLine("2 adultes+1 enfant+2 bébés").guestCount, "5");
  const stay = parseGuestLine("2 adultes, 1 enfant et 2 bébés");

  assert.deepEqual(
    [stay.guestCount, stay.guestCountStatus, stay.adults, stay.children, stay.infants],
    ["5", "inferred", "2", "1", "2"],
  );
  assert.deepEqual(getGuestCountPayload(stay), {
    guestCount: 5,
    adultsCount: 2,
    childrenCount: 1,
    infantsCount: 2,
    babyPresence: true,
  });
});

test("GUEST-02 : conserve le total explicite quand la répartition est inconnue", () => {
  const stay = parseGuestLine("4 voyageurs");
  assert.equal(stay.guestCount, "4");
  assert.equal(stay.guestCountStatus, "explicit");
  assert.deepEqual(getGuestCountPayload(stay), {
    guestCount: 4,
    adultsCount: null,
    childrenCount: null,
    infantsCount: null,
    babyPresence: null,
  });
});

test("GUEST-03 : déduit les adultes seulement depuis le total, les enfants et zéro bébé explicite", () => {
  const stay = parseGuestLine("4 voyageurs dont 1 enfant, sans bébé");
  assert.equal(stay.adults, "3");
  assert.equal(stay.adultsStatus, "inferred");
  assert.equal(stay.children, "1");
  assert.equal(stay.infants, "0");
  assert.equal(stay.guestCount, "4");
  assert.equal(stay.guestCountsIssue, null);
});

test("GUEST-04 : deux adultes ne renseignent pas les enfants ni le nombre de bébés", () => {
  const stay = parseGuestLine("2 adultes");
  assert.equal(stay.guestCount, "");
  assert.equal(stay.childrenStatus, "missing");
  assert.equal(stay.infantsStatus, "missing");
  assert.equal(getGuestCountPayload(stay).guestCount, null);
});

test("GUEST-05 : zéro enfant numérique est une valeur explicite", () => {
  const stay = parseGuestLine("0 enfant");
  assert.equal(stay.children, "0");
  assert.equal(stay.childrenStatus, "explicit");
});

test("GUEST-06 : « aucun enfant » représente un zéro explicite", () => {
  const stay = parseGuestLine("aucun enfant");
  assert.equal(stay.children, "0");
  assert.equal(stay.childrenStatus, "explicit");
});

test("GUEST-07 : « sans bébé » représente zéro bébé et non une valeur inconnue", () => {
  const stay = parseGuestLine("sans bébé");
  assert.equal(stay.infants, "0");
  assert.equal(stay.infantsStatus, "explicit");
  assert.equal(stay.hasBaby, "no");
  assert.deepEqual(getGuestCountPayload(stay), {
    guestCount: null,
    adultsCount: null,
    childrenCount: null,
    infantsCount: 0,
    babyPresence: false,
  });
});

test("GUEST-08 : le nombre exact de bébés est conservé", () => {
  const stay = parseGuestLine("2 bébés");
  assert.equal(stay.infants, "2");
  assert.equal(stay.infantsStatus, "explicit");
  assert.equal(getGuestCountPayload(stay).infantsCount, 2);
});

test("GUEST-09 : un bébé mentionné sans quantité garde la présence et propose la quantité", () => {
  const stay = parseGuestLine("bébé présent");
  assert.equal(stay.hasBaby, "yes");
  assert.equal(stay.hasBabyStatus, "explicit");
  assert.equal(stay.infants, "");
  assert.equal(stay.infantsStatus, "proposed");
  assert.deepEqual(getGuestCountPayload(stay), {
    guestCount: null,
    adultsCount: null,
    childrenCount: null,
    infantsCount: null,
    babyPresence: true,
  });
});

test("GUEST-10 : un nombre adulte négatif est invalide et ne devient pas positif", () => {
  const stay = parseGuestLine("-2 adultes");
  assert.equal(stay.adults, "");
  assert.equal(stay.adultsStatus, "invalid");
  assert.equal(isParsedStayReady(stay), false);
});

test("GUEST-11 : une quantité adulte décimale avec virgule est invalide", () => {
  const stay = parseGuestLine("1,5 adulte");
  assert.equal(stay.adults, "");
  assert.equal(stay.adultsStatus, "invalid");
  assert.equal(isParsedStayReady(stay), false);
});

test("GUEST-12 : une quantité adulte décimale avec point est invalide", () => {
  const stay = parseGuestLine("1.5 adulte");
  assert.equal(stay.adults, "");
  assert.equal(stay.adultsStatus, "invalid");
  assert.equal(isParsedStayReady(stay), false);
});

test("GUEST-13 : absence de bébé et nombre positif de bébés sont contradictoires", () => {
  const stay = parseGuestLine("sans bébé\n2 bébés");
  assert.equal(stay.infantsStatus, "invalid");
  assert.equal(stay.guestCountsIssue, "contradictory");
  assert.equal(isParsedStayReady(stay), false);
});

test("GUEST-14 : un total inférieur au nombre d’enfants est contradictoire", () => {
  const stay = parseGuestLine("3 voyageurs dont 4 enfants");
  assert.equal(stay.guestCountsIssue, "contradictory");
  assert.equal(isParsedStayReady(stay), false);
});

test("GUEST-15 : total et répartition complète incompatibles sont refusés", () => {
  const stay = parseGuestLine("5 voyageurs\n2 adultes\n1 enfant\n1 bébé");
  assert.equal(stay.guestCountsIssue, "contradictory");
  assert.equal(isParsedStayReady(stay), false);
});

test("GUEST-16 : plusieurs valeurs différentes pour une catégorie demandent résolution", () => {
  const stay = parseGuestLine("2 adultes\n3 adultes");
  assert.equal(stay.adults, "");
  assert.equal(stay.adultsStatus, "invalid");
  assert.equal(stay.guestCountsIssue, "contradictory");
  assert.equal(isParsedStayReady(stay), false);
});

test("GUEST-17 : aucune information voyageurs ne crée aucune quantité par défaut", () => {
  const stay = parseGuestLine("");
  assert.deepEqual(
    [stay.guestCount, stay.adults, stay.children, stay.infants, stay.hasBaby],
    ["", "", "", "", ""],
  );
  assert.deepEqual(getGuestCountPayload(stay), {
    guestCount: null,
    adultsCount: null,
    childrenCount: null,
    infantsCount: null,
    babyPresence: null,
  });
  assert.equal(isParsedStayReady(stay), true);
});

test("GUEST-18 : les quantités de plusieurs réservations restent isolées", () => {
  const stays = parsePlanningText([
    "Alice Martin",
    "10 juillet 2027 au 12 juillet 2027",
    "2 adultes, 0 enfant et 2 bébés",
    "Bob Durand",
    "14 juillet 2027 au 16 juillet 2027",
    "3 voyageurs",
  ].join("\n"), fallbackYear);

  assert.deepEqual(stays.map(({ guestCount, adults, infants }) => [guestCount, adults, infants]), [
    ["4", "2", "2"],
    ["3", "", ""],
  ]);
  assert.doesNotMatch(stays[0].raw, /Bob|3 voyageurs/);
  assert.doesNotMatch(stays[1].raw, /Alice|2 adultes|2 bébés/);
});

test("GUEST-19 : les modifications de quantités recalculent le total et détectent un conflit", () => {
  const stay = parseGuestLine("4 voyageurs, 1 enfant, sans bébé");
  stay.children = "2";
  refreshInferredAdults(stay);
  assert.equal(stay.adults, "2");
  stay.guestCount = "";
  refreshInferredAdults(stay);
  assert.equal(stay.adults, "");
  assert.equal(stay.adultsStatus, "missing");
  const input = { guestCount: "", adults: "2", children: "1", infants: "0", hasBaby: "no" };
  assert.equal(validateGuestCounts(input).guestCount, 3);

  const changed = { ...input, adults: "4" };
  assert.equal(validateGuestCounts(changed).guestCount, 5);
  assert.equal(validateGuestCounts({ ...changed, guestCount: "4" }).reason, "contradictory");
});

test("une présence connue impose une place sans fixer le nombre de bébés", () => {
  const stay = parseGuestLine("2 voyageurs, 2 adultes, bébé présent");
  assert.equal(stay.guestCountsIssue, "contradictory");
  assert.equal(isParsedStayReady(stay), false);
  assert.equal(stay.infants, "");
  assert.throws(() => getGuestCountPayload(stay));
});

test("GUEST-20 : formulaire et payload conservent les quantités exactes, zéros et inconnues", () => {
  const exact = parseGuestLine("5 voyageurs\n2 adultes\n1 enfant\n2 bébés");
  const unknownSplit = parseGuestLine("4 voyageurs");
  const exactForm = getParsedStayFormValues(exact);
  const unknownForm = getParsedStayFormValues(unknownSplit);

  assert.deepEqual(
    [exactForm.guestCount, exactForm.adults, exactForm.children, exactForm.infants],
    ["5", "2", "1", "2"],
  );
  assert.deepEqual(getGuestCountPayload(exactForm), {
    guestCount: 5,
    adultsCount: 2,
    childrenCount: 1,
    infantsCount: 2,
    babyPresence: true,
  });
  assert.deepEqual(
    [unknownForm.guestCount, unknownForm.adults, unknownForm.children, unknownForm.infants],
    ["4", "", "", ""],
  );
  assert.deepEqual(getGuestCountPayload(unknownForm), {
    guestCount: 4,
    adultsCount: null,
    childrenCount: null,
    infantsCount: null,
    babyPresence: null,
  });
});
