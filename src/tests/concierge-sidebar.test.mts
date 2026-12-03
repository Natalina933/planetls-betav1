import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  CONCIERGE_GROUPS_KEY,
  CONCIERGE_RAIL_KEY,
  getConciergeActiveLabel,
  groupConciergeNavigation,
  parseConciergeGroups,
} from "../app/components/dashboard/Sidebar/conciergeNavigation.ts";

const directory = "../app/components/dashboard/Sidebar/";
const sidebarSource = readFileSync(new URL(directory + "sidebarconfig.tsx", import.meta.url), "utf8");
const config = sidebarSource.split("  concierge: [")[1].split("  provider: [")[0];
const entries = [...config.matchAll(/(?:section: "([^"]+)", )?label: "([^"]+)",\s*path: "([^"]+)"/g)]
  .map(([, section, label, path]) => ({ section, label, path }));
const groups = groupConciergeNavigation(entries);
const prefix = "/dashboard/concierge";

test("la sidebar Conciergerie conserve l’ordre et les destinations des rubriques retenues", () => {
  assert.deepEqual(groups.map(({ section, items }) => [section, items.map(({ label, path }) => [label, path.slice(prefix.length) || "/"])]), [
    [undefined, [["Tableau de bord", "/"]]],
    ["Opérations", [["Planning", "/planning"], ["Missions et interventions", "/missions"], ["Maintenance", "/maintenance"], ["Voyageurs et séjours", "/sejours"], ["Logements", "/logements"]]],
    ["Relations et communication", [["Contacts propriétaires", "/contacts"], ["Rechercher un propriétaire", "/recherche"], ["Mes demandes", "/demandes"], ["Messagerie", "/messages"]]],
    ["Services et partenaires", [["Catalogue et packs de services", "/services-packages"]]],
    ["Gestion de l’activité", [["Documents", "/profile?tab=documents"], ["Devis et factures", "/billing"], ["Suivi financier", "/finances/overview"]]],
    ["Compte et assistance", [["Paramètres", "/settings"], ["Mon compte", "/profile?tab=overview"]]],
  ]);
});

test("les routes existent et la facturation n’a qu’une entrée", () => {
  const paths = entries.map(({ path }) => path);
  for (const path of paths) {
    assert.ok(existsSync(new URL(`../app${path.split("?")[0]}/page.tsx`, import.meta.url)), path);
  }
  assert.equal(paths.filter(path => path === prefix + "/billing").length, 1);
});

test("une seule entrée correspond à une destination, y compris les détails et les paramètres", () => {
  const current = (path: string, query = "") =>
    getConciergeActiveLabel(entries, prefix + path, query, ["overview", "documents", "fiche"]);
  assert.equal(current(""), "Tableau de bord");
  assert.equal(current("/billing", "quote=123"), "Devis et factures");
  assert.equal(current("/logements/123"), "Logements");
  assert.equal(current("/profile", "tab=documents&extra=1"), "Documents");
  for (const query of ["", "tab=overview", "tab=inconnu"]) assert.equal(current("/profile", query), "Mon compte");
  assert.equal(current("/profile", "tab=fiche"), undefined);
  assert.equal(current("/planning-other"), undefined);
  for (const path of ["/missions", "/missions/example", "/interventions/new"]) {
    assert.equal(current(path), "Missions et interventions");
  }
  assert.equal(current("/maintenance"), "Maintenance");
  assert.equal(current("/interventions/new-other"), undefined);
});

test("les préférences de groupes restaurent seulement les rubriques connues", () => {
  const sections = groups.flatMap(({ section }) => section ? [section] : []);
  assert.deepEqual(parseConciergeGroups('["Opérations","Compte et assistance","Opérations","ancien"]', sections), ["Opérations", "Compte et assistance"]);
  for (const value of [null, "{", "{}", "true"]) assert.deepEqual(parseConciergeGroups(value, sections), []);
  assert.notEqual(CONCIERGE_GROUPS_KEY, CONCIERGE_RAIL_KEY);
});

test("le contrat de rendu maintient le clavier, le rail et le polling des demandes", () => {
  const sidebar = readFileSync(new URL(directory + "Sidebar.tsx", import.meta.url), "utf8");
  const link = readFileSync(new URL(directory + "ConciergeSidebarLink.tsx", import.meta.url), "utf8");
  assert.match(config, /label: "Mes demandes",[\s\S]*?notificationKey: "concierge-requests"/);
  assert.match(sidebar, /setInterval\(refresh, 30000\)/);
  assert.match(sidebar, /aria-expanded=\{open\} aria-controls=\{groupId\}/);
  assert.match(sidebar, /hidden=\{!compact && !open\}/);
  assert.match(sidebar, /inert=\{isMobileViewport && !isOpen/);
  assert.match(sidebar, /previousFocus\.focus\(\)/);
  assert.match(link, /aria-current=\{active \? "page"/);
  assert.match(link, /onFocus=\{showTooltip\} onMouseEnter=\{showTooltip\}/);
});
