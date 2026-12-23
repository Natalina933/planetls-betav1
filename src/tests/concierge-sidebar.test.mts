import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { displayModes, displayModeOptions, preferenceKey } from "../features/shared/displayModes.ts";
import { readLocalPreference, saveLocalPreference, useLocalPreference } from "../features/shared/useLocalPreference.ts";
import {
  moveNavigationFavorite,
  parseNavigationFavoriteIds,
  toggleNavigationFavorite,
} from "../features/shared/navigationFavorites.ts";
import { conciergeKey } from "../app/dashboard/concierge/conciergePreferences.ts";
import { parseConciergeDashboardPreferences } from "../app/dashboard/concierge/dashboardModes.ts";
import {
  getConciergeActiveLabel,
  groupConciergeNavigation,
  parseConciergeGroups,
  resolveConciergeGroups,
} from "../app/components/dashboard/Sidebar/conciergeNavigation.ts";

const directory = "../app/components/dashboard/Sidebar/";
const sidebarSource = readFileSync(new URL(directory + "sidebarconfig.tsx", import.meta.url), "utf8");
const config = sidebarSource.split("  concierge: [")[1].split("  provider: [")[0];
const allEntries = [...config.matchAll(/(?:section: "([^"]+)", )?label: "([^"]+)",\s*path: "([^"]+)"/g)]
  .map(([, section, label, path]) => ({ section, label, path }));
const entries = allEntries.filter(item => item.path !== "/dashboard/concierge/welcome");
const groups = groupConciergeNavigation(entries);
const prefix = "/dashboard/concierge";

test("les trois modes conservent les mêmes destinations et la sélection, y compris Welcome si activé", () => {
  assert.deepEqual(Object.values(displayModes), ["Simplifié", "Standard", "Expert"]);
  for (const list of [entries, allEntries]) {
    const result = groupConciergeNavigation(list);
    assert.equal(result.filter(group => group.section).length, 7);
    const visible = result.flatMap(group => group.items);
    assert.deepEqual(visible.map(item => item.path).sort(), list.map(item => item.path).sort());
    assert.equal(getConciergeActiveLabel(visible, prefix + "/profile", "tab=documents"), "Documents");
    assert.equal(getConciergeActiveLabel(visible, prefix + "/interventions/new", ""), "Missions et interventions");
  }
});

test("les préférences invalides reviennent au mode Standard sans dépendre de l’offre", () => {
  for (const raw of [null, "{", "null", "{}", '{"mode":"business"}', '{"mode":"constructor"}']) {
    assert.equal(parseConciergeDashboardPreferences(raw, "standard").mode, "standard");
  }
  for (const mode of displayModeOptions) {
    const prefs = parseConciergeDashboardPreferences(JSON.stringify({ mode, operatingMode: "mixed", offer: "free" }), "standard");
    assert.deepEqual(prefs, { mode, operatingMode: "mixed", contrast: "standard", textScale: "normal", showFavorites: false });
  }
});

test("les favoris sont masqués par défaut et toute valeur invalide reste désactivée", () => {
  assert.equal(parseConciergeDashboardPreferences(null, "standard").showFavorites, false);
  assert.equal(parseConciergeDashboardPreferences('{"showFavorites":true}', "standard").showFavorites, true);
  for (const value of ['{"showFavorites":"true"}', '{"showFavorites":1}', '{"showFavorites":null}']) {
    assert.equal(parseConciergeDashboardPreferences(value, "standard").showFavorites, false);
  }
});

test("les favoris conservent uniquement des routes disponibles, uniques et ordonnées", () => {
  const available = ["/dashboard/concierge/planning", "/dashboard/concierge/messages"];
  assert.deepEqual(parseNavigationFavoriteIds(null, available), []);
  assert.deepEqual(parseNavigationFavoriteIds('["/dashboard/concierge/planning","/obsolete","/dashboard/concierge/planning",3]', available), [
    "/dashboard/concierge/planning",
  ]);
  for (const raw of ["{", "null", "{}", "true", '"une chaîne"']) {
    assert.deepEqual(parseNavigationFavoriteIds(raw, available), []);
  }

  const planning = available[0];
  const messages = available[1];
  assert.deepEqual(toggleNavigationFavorite([], planning), [planning]);
  assert.deepEqual(toggleNavigationFavorite([planning], planning), []);
  assert.deepEqual(toggleNavigationFavorite([planning], messages), [planning, messages]);
  assert.deepEqual(moveNavigationFavorite([planning, messages], messages, -1), [messages, planning]);
  assert.deepEqual(moveNavigationFavorite([planning, messages], planning, -1), [planning, messages]);
  assert.deepEqual(moveNavigationFavorite([planning, messages], messages, 1), [planning, messages]);
});

test("les préférences déjà rattachées à un compte préservent les modes compatibles", () => {
  assert.notEqual(conciergeKey("A", "dashboard"), conciergeKey("B", "dashboard"));
  assert.notEqual(conciergeKey("A", "dashboard"), preferenceKey("owner", "A", "dashboard"));
  assert.equal(conciergeKey("A", "favorites"), "planetls:concierge:A:favorites");
  assert.notEqual(conciergeKey("A", "favorites"), conciergeKey("B", "favorites"));
  assert.notEqual(conciergeKey("A", "favorites"), preferenceKey("owner", "A", "favorites"));
  assert.equal(conciergeKey(null, "dashboard"), null);
  assert.equal(conciergeKey(" ", "dashboard"), null);
  assert.equal(parseConciergeDashboardPreferences('{"mode":"essential"}', "standard").mode, "simple");
  assert.equal(parseConciergeDashboardPreferences('{"mode":"expert"}', "standard").mode, "expert");
  assert.equal(parseConciergeDashboardPreferences('{"mode":"standard"}', "expert").mode, "standard");
});

test("le hook n’importe pas automatiquement les anciennes préférences anonymes", () => {
  const source = readFileSync(new URL("../app/dashboard/concierge/useConciergePreferences.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /migrateConciergePreferences|CONCIERGE_DASHBOARD_STORAGE_KEY/);
  assert.match(source, /status === "authenticated"/);
  assert.match(source, /conciergeKey\(account, "dashboard"\)/);
});

test("le repli mémoire est isolé par espace et par compte si localStorage est indisponible", () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const blockedWindow = {
    get localStorage(): Storage { throw new Error("storage blocked"); },
    dispatchEvent: () => true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  } as unknown as Window;
  Object.defineProperty(globalThis, "window", { configurable: true, value: blockedWindow });
  try {
    const keyA = conciergeKey("memory-test-A", "dashboard")!;
    const keyB = conciergeKey("memory-test-B", "dashboard")!;
    const favoritesA = conciergeKey("memory-test-A", "favorites")!;
    const favoritesB = conciergeKey("memory-test-B", "favorites")!;
    const ownerKey = preferenceKey("owner", "memory-test-A", "dashboard");
    assert.equal(readLocalPreference(keyA), null);
    saveLocalPreference(keyA, '{"mode":"expert"}');
    assert.equal(readLocalPreference(keyA), '{"mode":"expert"}');
    assert.equal(readLocalPreference(keyB), null);
    assert.equal(readLocalPreference(ownerKey), null);
    saveLocalPreference(favoritesA, '["/dashboard/concierge/planning"]');
    assert.equal(readLocalPreference(favoritesA), '["/dashboard/concierge/planning"]');
    assert.equal(readLocalPreference(favoritesB), null);
    saveLocalPreference(null, "ignored");
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("le snapshot serveur du hook ne lit pas localStorage", () => {
  function PreferenceProbe() {
    const [value] = useLocalPreference("planetls:concierge:ssr-test:dashboard");
    return createElement("span", null, value ?? "default");
  }
  assert.equal(renderToString(createElement(PreferenceProbe)), "<span>default</span>");
});

test("le mode est contrôlé depuis le cockpit et les alertes restent indépendantes du mode", () => {
  const sidebar = readFileSync(new URL(directory + "Sidebar.tsx", import.meta.url), "utf8");
  const controls = readFileSync(new URL("../app/dashboard/concierge/ConciergeDashboardModeControls.tsx", import.meta.url), "utf8");
  assert.match(sidebar, /useConciergePreferences\(/);
  assert.doesNotMatch(sidebar, /updatePreference\("mode",|conciergeGroupsForMode/);
  assert.match(controls, /useConciergePreferences\(/);
  assert.match(controls, /updatePreference\("mode",/);
  for (const file of ["../app/components/dashboard/navbar/DashboardNavbar.tsx", "../app/dashboard/concierge/ConciergeReferenceDashboard.tsx"]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(source, /\/dashboard\/concierge\/alertes/);
    assert.doesNotMatch(source, /useConciergePreferences/);
  }
});

test("la sidebar Conciergerie conserve l’ordre et les destinations des rubriques retenues", () => {
  assert.deepEqual(groups.map(({ section, items }) => [section, items.map(({ label, path }) => [label, path.slice(prefix.length) || "/"])]), [
    [undefined, [["Tableau de bord", "/"]]],
    ["Opérations", [["Planning", "/planning"], ["Missions et interventions", "/missions"], ["Maintenance", "/maintenance"], ["Voyageurs et séjours", "/sejours"], ["Logements", "/logements"]]],
    ["Relations et communication", [["Contacts propriétaires", "/contacts"], ["Messagerie", "/messages"]]],
    ["Réseau et collaborations", [["Rechercher un propriétaire", "/recherche"], ["Mes demandes", "/demandes"]]],
    ["Stocks et ressources", [["Besoins estimés en stock", "/stocks"]]],
    ["Services et commercial", [["Catalogue et packs de services", "/services-packages"]]],
    ["Gestion de l’activité", [["Documents", "/profile?tab=documents"], ["Devis et factures", "/billing"], ["Suivi financier", "/finances/overview"]]],
    ["Compte et assistance", [["Paramètres", "/settings"], ["Mon compte", "/profile?tab=overview"]]],
  ]);
});

test("Welcome reste une démo conditionnelle des opérations", () => {
  assert.match(config, /process\.env\.NODE_ENV === "development" && process\.env\.NEXT_PUBLIC_PLANETLS_WELCOME_DEMO === "true"\s*\? \[\{ label: "PlanetLS Welcome"/);
  assert.equal(groupConciergeNavigation(allEntries).find(group => group.section === "Opérations")?.items.at(-1)?.path, prefix + "/welcome");
  assert.equal(getConciergeActiveLabel(entries, prefix + "/welcome", ""), undefined);
});

test("les routes existent et chaque destination est unique et active", () => {
  const paths = allEntries.map(({ path }) => path);
  assert.equal(new Set(paths).size, paths.length);
  assert.equal(new Set(allEntries.map(item => item.label)).size, paths.length);
  for (const { path, label } of allEntries) {
    const [pathname, query = ""] = path.split("?");
    assert.equal(getConciergeActiveLabel(allEntries, pathname, query), label);
  }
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
  assert.deepEqual(parseConciergeGroups(JSON.stringify(sections), sections), sections);
  assert.deepEqual(parseConciergeGroups('["Opérations","Compte et assistance","Opérations","ancien"]', sections), ["Opérations", "Compte et assistance"]);
  for (const value of [null, "{", "{}", "true"]) assert.deepEqual(parseConciergeGroups(value, sections), []);
});

test("les groupes communs priment sur Standard puis Expert, y compris une liste vide", () => {
  const sections = groups.flatMap(({ section }) => section ? [section] : []);
  const standard = '["Opérations","Services et partenaires"]';
  const expert = '["Stocks et ressources"]';
  assert.deepEqual(resolveConciergeGroups(null, standard, expert, sections), ["Opérations", "Services et commercial"]);
  assert.deepEqual(resolveConciergeGroups("[]", standard, expert, sections), []);
  assert.deepEqual(resolveConciergeGroups('["Compte et assistance"]', standard, expert, sections), ["Compte et assistance"]);
  assert.deepEqual(resolveConciergeGroups("{", "{}", expert, sections), ["Stocks et ressources"]);
  assert.deepEqual(resolveConciergeGroups('[1]', null, null, sections), []);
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
  assert.match(link, /aria-current=\{currentPage \? "page"/);
  assert.match(link, /onFocus=\{showTooltip\} onMouseEnter=\{showTooltip\}/);
});

test("les favoris réutilisent la clé Conciergerie, les routes visibles et les contrôles clavier", () => {
  const sidebar = readFileSync(new URL(directory + "Sidebar.tsx", import.meta.url), "utf8");
  const link = readFileSync(new URL(directory + "ConciergeSidebarLink.tsx", import.meta.url), "utf8");
  assert.match(sidebar, /useLocalPreference\(conciergeKey\(account, "favorites"\)\)/);
  assert.match(sidebar, /parseNavigationFavoriteIds\(storedFavorites, conciergeItems\.map\(item => item\.path\)\)/);
  assert.match(sidebar, /isConcierge && showFavorites && favoriteItems\.length > 0/);
  assert.match(sidebar, /window\.confirm\(/);
  assert.match(sidebar, /aria-labelledby=\{favoritesHeadingId\}/);
  assert.match(sidebar, /moveNavigationFavorite\(favoriteIds, item\.path, direction\)/);
  assert.match(link, /favorite \? "Retirer" : "Ajouter"/);
  assert.match(link, /showFavoriteControl && <button/);
  assert.match(link, /Déplacer \$\{item\.label\} vers le haut/);
  assert.match(link, /Déplacer \$\{item\.label\} vers le bas/);
});
