import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const Placeholder = ({ children }: { children?: React.ReactNode }) => React.createElement("div", null, children);
function load(relative: string, imports: Record<string, unknown> = {}) {
  const result: Record<string, React.ComponentType<Record<string, unknown>>> = {};
  const code = ts.transpileModule(readFileSync(new URL(relative, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  new Function("require", "exports", code)((name: string) => {
    if (name in imports) return imports[name];
    if (name === "react" || name === "react/jsx-runtime") return require(name);
    if (name.endsWith(".scss")) return { __esModule: true, default: {} };
    if (name === "next/image" || name === "next/link") return { __esModule: true, default: Placeholder };
    return new Proxy({}, { get: () => Placeholder });
  }, result);
  return result;
}
const Network = load("../features/shared/components/PlanetLSNetworkCard.tsx").PlanetLSNetworkCard;
const content = { eyebrow: "Réseau", title: "Professionnels", description: "Réseau local", exploreLabel: "Explorer",
  exploreHref: "/dashboard/owner/concierges", featuredLabel: "À découvrir", profileLinkLabel: "Profil" };
test("réseau vide : aucune mission de démonstration ni échéance inventée", () => {
  const html = renderToStaticMarkup(React.createElement(Network, { content, emptyMessage: "Aucun professionnel" }));
  assert.ok(html.includes("Aucun professionnel"));
  for (const text of ["Ménage à terminer", "Dépannage serrure", "Check-out urgent", "15:30", "Aujourd&#x27;hui"])
    assert.ok(!html.includes(text));
});
test("réseau : conserve seulement les missions fournies", () => {
  const html = renderToStaticMarkup(React.createElement(Network, { content, emptyMessage: "Vide",
    urgentMissions: [{ id: "actual", displayText: "Mission de recette réelle", href: "/dashboard/owner/missions/actual" }] }));
  assert.ok(html.includes("Mission de recette réelle"));
  assert.ok(!html.includes("Dépannage serrure"));
});
test("urgence sans date : aucune échéance aujourd'hui supposée", () => {
  let observed: Record<string, unknown> = {};
  const Spotlight = load("../features/owner-dashboard/OwnerNetworkSpotlight.tsx", {
    "@/features/shared/components/PlanetLSNetworkCard": { PlanetLSNetworkCard: (props: Record<string, unknown>) => {
      observed = props; return null;
    } },
  }).OwnerNetworkSpotlight;
  renderToStaticMarkup(React.createElement(Spotlight, { housing: [], urgentMissions: [{ id: "actual", title: "Urgence" }] }));
  const missions = observed.urgentMissions as { displayText: string }[];
  assert.match(missions[0].displayText, /Date non planifiée/);
  assert.doesNotMatch(missions[0].displayText, /Aujourd'hui/);
});
