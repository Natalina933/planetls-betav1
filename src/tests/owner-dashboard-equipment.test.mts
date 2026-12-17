import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import React from "react";
import { HOUSING_EQUIPMENT_LABELS } from "../app/lib/housingEquipmentCatalog.ts";
import { SERVICE_CATEGORY_ICON_PATHS } from "../app/lib/serviceCategoryIcon.ts";
import { renderToStaticMarkup } from "react-dom/server";
import { readHousingAmenities, normalizeHousingRow, type HousingRow } from "../types/housing.ts";

const require = createRequire(import.meta.url);
const compile = (path: string) => ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;
const content = {};
new Function("exports", compile("../features/owner-dashboard/ownerDashboardContent.ts"))(content);
const component = {} as { default: React.ComponentType<Record<string, unknown>> };
const Placeholder = ({ children }: { children?: React.ReactNode }) => React.createElement("div", null, children);
new Function("require", "exports", compile("../features/owner-dashboard/OwnerDashboardView.tsx"))((name: string) => {
  if (name === "react" || name === "react/jsx-runtime") return require(name);
  if (name === "next/navigation") return { useRouter: () => ({}) };
  if (name === "./CockpitInsights") return { useActivePartners: () => [], ActivePartners: Placeholder, InvoiceChart: Placeholder };
  if (name === "@/app/lib/housingEquipmentCatalog") return { HOUSING_EQUIPMENT_LABELS };
  if (name === "@/app/lib/serviceCategoryIcon") return { SERVICE_CATEGORY_ICON_PATHS };
  if (name === "@/types/housing") return { readHousingAmenities };
  if (name === "./ownerDashboardContent") return content;
  if (name.endsWith(".scss")) return { __esModule: true, default: {} };
  if (name === "next/link" || name === "next/image") return { __esModule: true, default: Placeholder };
  return new Proxy({}, { get: (_target, key) => key === "OWNER_CONFIGURATION_STEPS" ? [] : Placeholder });
}, component);

const cases: [string, unknown, string[]][] = [
  ["texte historique", { equipements: " Wi-Fi, Piscine, Parking, Terrasse " }, ["Wi-Fi", "Piscine", "Parking", "Terrasse"]],
  ["tableau actuel", { equipements: ["Wi-Fi", "Piscine", "Parking", "Terrasse"] }, ["Wi-Fi", "Piscine", "Parking", "Terrasse"]],
  ["alias amenities", { amenities: ["Wi-Fi", "Piscine"] }, ["Wi-Fi", "Piscine"]],
  ["alias texte", { amenities: "Wi-Fi, Piscine" }, ["Wi-Fi", "Piscine"]],
  ["fusion sans doublon", { amenities: ["Wi-Fi"], equipements: "Wi-Fi, Parking" }, ["Wi-Fi", "Parking"]],
  ["null", null, []], ["absent", undefined, []], ["champ nul", { equipements: null }, []],
  ["objet inattendu", { equipements: { slice: "incorrect" }, amenities: 42 }, []],
  ["tableau hétérogène", { equipements: [null, 42, {}, " Wi-Fi ", ""] }, ["Wi-Fi"]],
];
for (const [label, infos, expected] of cases) test(`cockpit équipements : ${label}, normalisation et rendu sans plantage`, () => {
  assert.deepEqual(readHousingAmenities(infos), expected);
  assert.deepEqual(normalizeHousingRow({ infos } as HousingRow).characteristics.amenities, expected);
  const data = { properties: [{ id: 1, nom_logement: "Logement test", infos }], missions: [], quotes: [],
    serviceRequests: [], invoices: [], pendingInvoices: [], conversations: [], documents: [],
    latestQuotes: [], latestInvoices: [], activationCompletion: {}, loading: false };
  const html = renderToStaticMarkup(React.createElement(component.default, { data, userId: "fixture", name: "Test" }));
  if (expected.length) assert.ok(html.includes(expected.slice(0, 3).join(" · ")));
  if (expected.length > 3) assert.ok(!html.includes(expected[3]));
});
