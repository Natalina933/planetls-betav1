import test from "node:test";
import assert from "node:assert/strict";
import { normalizeHousingRow, readHousingPlatforms, validateHousingChoices, type HousingRow } from "../types/housing.ts";

import {
  buildCreateLogementPayload,
  buildCreateLogementSummary,
  createInitialManualForm,
  validateCreateLogementForm,
} from "../app/dashboard/concierge/logements/create/createLogementHelpers.ts";

test("les choix propriétaires conservent les valeurs historiques et les noms libres", () => {
  const platform = "Office local, réseau côtier";
  assert.deepEqual(readHousingPlatforms({
    platforms: ["Airbnb", platform],
    plateformes: ["Booking", "Airbnb"],
    platform,
  }, "Direct"), ["Airbnb", platform, "Booking", "Direct"]);
  assert.deepEqual(readHousingPlatforms({ platform: "Booking, Abritel" }, null), ["Booking", "Abritel"]);
  assert.deepEqual(readHousingPlatforms({}, "Canal historique"), ["Canal historique"]);
  const legacy: HousingRow = {
    id: 1, external_id: null, nom_logement: null, ville: null, adresse: null,
    plateforme: null, statut: null, photo_principale: null,
    infos: { amenities: ["Wi-Fi"], equipements: "Piscine, Parking privé" },
    proprietaire: null, location: null, menage: null, planning: null, documents: null,
    contrat: null, tarifs: null, notes: null, created_at: null, updated_at: null,
  };
  assert.deepEqual(normalizeHousingRow(legacy).characteristics.amenities, ["Wi-Fi", "Piscine", "Parking privé"]);
  const payload = buildCreateLogementPayload({
    ...createInitialManualForm("manager-1"),
    platform: "",
    platforms: ["Booking", platform],
    amenityList: ["Wi-Fi", "Jeux, livres et BD"],
  });
  assert.equal(payload.plateforme, null);
  assert.deepEqual((payload.infos as Record<string, unknown>).platforms, ["Booking", platform]);
  assert.deepEqual((payload.infos as Record<string, unknown>).amenities, ["Wi-Fi", "Jeux, livres et BD"]);
  assert.deepEqual((payload.infos as Record<string, unknown>).equipements, ["Wi-Fi", "Jeux, livres et BD"]);
});

test("le contrat serveur refuse les listes invalides et une principale hors sélection", () => {
  assert.equal(validateHousingChoices(undefined, undefined, "Airbnb"), null);
  assert.equal(validateHousingChoices(["Airbnb", "Gîtes de France"], ["Piscine", "Coffre à jouets"], null), null);
  assert.equal(validateHousingChoices(["Airbnb"], [], "Airbnb"), null);
  assert.match(validateHousingChoices("Airbnb", [], null) ?? "", /plateformes de diffusion/);
  assert.match(validateHousingChoices([], [" "], null) ?? "", /équipements/);
  assert.match(validateHousingChoices(undefined, "Piscine, Parking privé", null) ?? "", /équipements/);
  assert.match(validateHousingChoices(["Airbnb"], [], "Expedia") ?? "", /faire partie/);
  assert.match(validateHousingChoices([], [], false) ?? "", /nom de plateforme/);
});

test("validateCreateLogementForm enforces the guided manual flow", () => {
  const form = createInitialManualForm("manager-1");
  assert.equal(validateCreateLogementForm(form), "Le nom du logement est obligatoire.");

  const partiallyFilled = {
    ...form,
    housingName: "Appart Montmartre",
    addressLine1: "12 rue des Abbesses",
    city: "Paris",
    surfaceSqm: "45",
    bedroomCount: "1",
    services: [],
    owner: {
      ...form.owner,
      fullName: "Jean Dupont",
      email: "jean@email.com",
    },
  };
  assert.equal(
    validateCreateLogementForm(partiallyFilled),
    "Ajoutez au moins un service associé pour finaliser la création manuelle.",
  );
});

test("buildCreateLogementPayload maps the new manual form to legacy-compatible housing JSON columns", () => {
  const form = {
    ...createInitialManualForm("manager-1"),
    housingName: "Appart Montmartre",
    addressLine1: "12 rue des Abbesses",
    postalCode: "75018",
    city: "Paris",
    surfaceSqm: "45",
    guestCapacity: "2",
    bedroomCount: "2",
    photo: "https://cdn.test/photo-2.jpg",
    photos: ["https://cdn.test/photo-1.jpg", "https://cdn.test/photo-2.jpg"],
    amenities: "Wifi, Balcon",
    owner: {
      ...createInitialManualForm("manager-1").owner,
      profileId: "owner-1",
      managerProfileId: "manager-1",
      fullName: "Jean Dupont",
      email: "jean@email.com",
      phone: "0600000000",
      companyName: "",
      city: "Paris",
      notes: "",
      source: "directory" as const,
    },
    services: [
      {
        id: "service-1",
        label: "Menage hebdo",
        category: "Menage",
        frequency: "Hebdomadaire",
        unitPrice: "80",
        totalPrice: "320",
        notes: "4 passages",
      },
    ],
  };

  const payload = buildCreateLogementPayload(form);
  assert.equal(payload.nom_logement, "Appart Montmartre");
  assert.equal(payload.ville, "Paris");
  assert.equal(payload.photo_principale, "https://cdn.test/photo-2.jpg");
  assert.equal((payload.proprietaire as Record<string, unknown>).owner_profile_id, "owner-1");
  assert.equal((payload.proprietaire as Record<string, unknown>).manager_profile_id, "manager-1");
  assert.equal((payload.location as Record<string, unknown>).postal_code, "75018");
  assert.equal((payload.infos as Record<string, unknown>).guest_capacity, 2);
  assert.equal((payload.infos as Record<string, unknown>).capacite, 2);
  assert.deepEqual((payload.infos as Record<string, unknown>).photos, [
    "https://cdn.test/photo-1.jpg",
    "https://cdn.test/photo-2.jpg",
  ]);
  assert.equal(((payload.menage as Record<string, unknown>).services as Array<Record<string, unknown>>)[0]?.label, "Menage hebdo");
});

test("createInitialManualForm keeps owner profile empty until a real owner is selected", () => {
  const form = createInitialManualForm("manager-1");

  assert.equal(form.owner.profileId, null);
  assert.equal(form.owner.managerProfileId, "manager-1");
});

test("buildCreateLogementSummary exposes the premium guided preview", () => {
  const form = {
    ...createInitialManualForm("manager-1"),
    housingName: "Appart Montmartre",
    propertyType: "Appartement",
    addressLine1: "12 rue des Abbesses",
    city: "Paris",
    surfaceSqm: "45",
    owner: {
      ...createInitialManualForm("manager-1").owner,
      profileId: "owner-1",
      managerProfileId: "manager-1",
      fullName: "Jean Dupont",
      email: "jean@email.com",
      phone: "",
      companyName: "",
      city: "Paris",
      notes: "",
      source: "manual" as const,
    },
  };

  assert.deepEqual(buildCreateLogementSummary(form), [
    { label: "Logement", value: "Appart Montmartre" },
    { label: "Propriétaire", value: "Jean Dupont" },
    { label: "Adresse", value: "12 rue des Abbesses" },
    { label: "Ville", value: "Paris" },
    { label: "Type", value: "Appartement" },
    { label: "Surface", value: "45 m2" },
    { label: "Services", value: "1" },
    { label: "Flux", value: "Manuel" },
  ]);
});
