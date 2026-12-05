import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";

const native = createRequire(import.meta.url);
const code = ts.transpileModule(readFileSync(new URL("../../app/dashboard/admin/AdminPeopleWorkspace.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;
export const A = "11111111-1111-4111-8111-111111111111";
export const B = "22222222-2222-4222-8222-222222222222";
export const settle = () => new Promise<void>(resolve => setImmediate(resolve));
const user = (id: string) => ({
  id, displayName: id === A ? "Compte A" : "Compte B", email: "synthetic@example.invalid", role: "owner", roleBucket: "owner",
  status: "active", onboardingComplete: id === B, healthFlags: [], companyName: null, city: null, phone: null,
  createdAt: null, updatedAt: null, lastSignInAt: null, emailConfirmedAt: null, onboardingCompletedAt: null,
  propertyCount: 0, requestCount: 0, ownerMissionCount: 0, conciergeMissionCount: 0, recipientCount: 0, clientCount: 0, pricingCount: 0,
});
export const detail = (id: string) => ({
  user: user(id), metrics: {}, collections: { properties: [], ownerRequests: [], conciergeRequests: [],
    ownerMissions: [], conciergeMissions: [], pricing: [], providerClients: [] },
});
const response = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;
type Node = { type?: unknown; key?: unknown; props?: Record<string, any> };
function nodes(tree: unknown): Node[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object") return [];
  const node = tree as Node;
  return [node, ...nodes(node.props?.children)];
}
function text(tree: unknown): string {
  if (Array.isArray(tree)) return tree.map(text).join("");
  if (typeof tree === "string" || typeof tree === "number") return String(tree);
  return tree && typeof tree === "object" ? text((tree as Node).props?.children) : "";
}

export function workspace() {
  type Slot = { value?: any; deps?: unknown[]; cleanup?: () => void };
  const slots: Slot[] = [];
  let index = 0;
  let effects: (() => void)[] = [];
  let tree: unknown;
  const next = () => slots[index++] ?? (slots[index - 1] = {});
  const changed = (slot: Slot, deps: unknown[]) => !slot.deps || slot.deps.some((value, i) => value !== deps[i]);
  const react = {
    useState(initial: unknown) {
      const slot = next();
      if (!("value" in slot)) slot.value = initial;
      return [slot.value, (value: any) => { slot.value = typeof value === "function" ? value(slot.value) : value; }];
    },
    useRef(initial: unknown) { const slot = next(); if (!("value" in slot)) slot.value = { current: initial }; return slot.value; },
    useMemo(fn: () => unknown, deps: unknown[]) { const slot = next(); if (changed(slot, deps)) { slot.deps = deps; slot.value = fn(); } return slot.value; },
    useCallback(fn: unknown, deps: unknown[]) { return react.useMemo(() => fn, deps); },
    useEffect(effect: () => (() => void) | void, deps: unknown[]) {
      const slot = next();
      if (changed(slot, deps)) effects.push(() => { slot.cleanup?.(); slot.deps = deps; slot.cleanup = effect() ?? undefined; });
    },
  };
  const reads: { id: string; signal?: AbortSignal | null; resolve: (value: Response) => void; reject: (error: Error) => void }[] = [];
  const patches: { id: string; body: Record<string, unknown>; resolve: (value: Response) => void }[] = [];
  const state = { holdPatches: false };
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url === "/api/admin/overview") return response({ users: [user(A), user(B)], summary: {}, spotlights: { recentlySignedIn: [], onboardingAlerts: [] } });
    const id = url.split("/").at(-1)!;
    if (init?.method === "PATCH") {
      return new Promise<Response>(resolve => {
        patches.push({ id, body: JSON.parse(String(init.body)), resolve });
        if (!state.holdPatches) resolve(response({ ok: true }));
      });
    }
    return new Promise<Response>((resolve, reject) => reads.push({ id, signal: init?.signal, resolve, reject }));
  };
  const stub = function ComponentStub() { return null; };
  const exports = {} as { AdminPeopleWorkspace: (props: { scope: string }) => unknown };
  new Function("require", "exports", "fetch", "window", code)((name: string) => {
    if (name === "react") return react;
    if (name === "./adminNavigation") return { buildAdminNavItems: () => [], buildAdminShortcuts: () => [] };
    if (name === "./AdminOperations") return {
      normalizeAdminText: (value: string) => value.toLowerCase(), formatAdminDate: () => "—",
      AdminEmptyState: stub, AdminKpiGrid: stub, AdminStatusBadge: stub,
    };
    if (name === "./AdminVisuals") return { AdminBubblePanel: stub, AdminDonutCard: stub, AdminGaugeCard: stub, AdminToneLegend: stub };
    if (name === "./ProviderDocumentReviewPanel") return { ProviderDocumentReviewPanel: stub };
    if (name === "@/components/dashboard") return { DashboardLayout: stub, DashboardPanel: stub };
    if (name.endsWith(".module.scss")) return { __esModule: true, default: new Proxy({}, { get: (_target, key) => String(key) }) };
    return native(name);
  }, exports, fetcher, { setTimeout: () => 0 });
  return {
    state, reads, patches,
    render() { index = 0; effects = []; tree = exports.AdminPeopleWorkspace({ scope: "all" }); effects.forEach(effect => effect()); return tree; },
    open(id: string) {
      const article = nodes(tree).find(node => node.type === "article" && node.key === id);
      const button = nodes(article).find(node => node.type === "button" && text(node) === "Voir la fiche");
      if (!button) throw new Error(`Sélection introuvable : ${id}`);
      button.props!.onClick();
    },
    button(label: RegExp) { return nodes(tree).find(node => node.type === "button" && label.test(text(node))); },
    roleSelect() { return nodes(tree).find(node => node.type === "select" && typeof node.props?.onChange === "function" && nodes(node).some(item => item.props?.value === "super_admin")); },
    alertText() { return nodes(tree).filter(node => node.props?.role === "alert").map(text).join(" "); },
    detailLoading() { return text(tree).includes("Chargement de la fiche utilisateur"); },
    detailName() {
      const panel = nodes(tree).find(node => node.props?.className === "detailPanel");
      return text(nodes(panel).find(node => node.type === "h3"));
    },
    resolveRead(id: string, position: number, body: unknown = detail(id), status = 200) { reads.filter(read => read.id === id)[position].resolve(response(body, status)); },
    unmount() { slots.forEach(slot => slot.cleanup?.()); },
    response,
  };
}
export async function mountWorkspace() {
  const f = workspace();
  f.render(); await settle(); f.render(); await settle(); f.render();
  return f;
}
