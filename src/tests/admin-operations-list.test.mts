import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const native = createRequire(import.meta.url);
function compile(file: string) {
  return ts.transpileModule(readFileSync(new URL(`../app/dashboard/admin/${file}`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
}
const hookCode = compile("useAdminOperationsList.ts");
const settle = () => new Promise<void>(resolve => setImmediate(resolve));

function fixture(collection: "missions" | "requests", fetcher: typeof fetch) {
  type Slot = { value?: unknown; deps?: unknown[]; cleanup?: () => void };
  const slots: Slot[] = [];
  let cursor = 0;
  let pending: (() => void)[] = [];
  const next = () => slots[cursor++] ?? (slots[cursor - 1] = {});
  const changed = (slot: Slot, deps: unknown[]) => !slot.deps || slot.deps.some((value, index) => value !== deps[index]);
  const react = {
    useState(initial: unknown) {
      const slot = next();
      if (!("value" in slot)) slot.value = initial;
      return [slot.value, (value: unknown) => { slot.value = typeof value === "function" ? value(slot.value) : value; }];
    },
    useRef(initial: unknown) {
      const slot = next();
      if (!("value" in slot)) slot.value = { current: initial };
      return slot.value;
    },
    useCallback(fn: unknown, deps: unknown[]) {
      const slot = next();
      if (changed(slot, deps)) { slot.value = fn; slot.deps = deps; }
      return slot.value;
    },
    useEffect(effect: () => (() => void), deps: unknown[]) {
      const slot = next();
      if (changed(slot, deps)) pending.push(() => { slot.cleanup?.(); slot.deps = deps; slot.cleanup = effect(); });
    },
  };
  const exports = {} as typeof import("../app/dashboard/admin/useAdminOperationsList");
  new Function("require", "exports", "fetch", hookCode)((name: string) => {
    if (name === "react") return react;
    throw new Error(`Import inattendu : ${name}`);
  }, exports, fetcher);
  return {
    render() {
      cursor = 0;
      pending = [];
      const state = exports.useAdminOperationsList<{ id: string; title?: string }>(collection);
      pending.forEach(effect => effect());
      return state;
    },
    unmount() { slots.forEach(slot => slot.cleanup?.()); },
  };
}

test("Les refus HTTP, pannes et réponses invalides restent des erreurs avec reprise", async () => {
  for (const collection of ["missions", "requests"] as const) {
    for (const failure of [401, 403, 503, 500, "network", "json", "shape", "cursor"] as const) {
      let recovered = false;
      const f = fixture(collection, async () => {
        if (recovered) return Response.json({ [collection]: [], nextOffset: null });
        if (typeof failure === "number") return Response.json({ error: "private-diagnostic" }, { status: failure });
        if (failure === "network") throw new Error("private-network-secret");
        if (failure === "json") return new Response("broken json");
        if (failure === "cursor") return Response.json({ [collection]: [], nextOffset: 0 });
        return Response.json({ nextOffset: null });
      });
      f.render();
      await settle();
      const failed = f.render();
      assert.equal(failed.loading, false);
      assert.ok(failed.error, `${collection}/${failure}`);
      assert.doesNotMatch(failed.error, /private-/);
      assert.deepEqual(failed.items, []);
      recovered = true;
      failed.retry();
      await settle();
      const ready = f.render();
      assert.equal(ready.error, null);
      assert.deepEqual(ready.items, []);
      assert.equal(ready.hasMore, false);
      f.unmount();
    }
  }
});

test("Pagination : curseur serveur malgré une liste courte, échec conservé et réessai sans doublons", async () => {
  for (const collection of ["missions", "requests"] as const) {
    const offsets: number[] = [];
    let unavailable = true;
    const f = fixture(collection, async (input, init) => {
      assert.equal(init?.method, undefined);
      assert.equal(init?.cache, "no-store");
      const offset = Number(new URL(String(input), "http://localhost").searchParams.get("offset"));
      offsets.push(offset);
      if (offset === 0) return Response.json({ [collection]: [{ id: "one" }], nextOffset: 200 });
      if (unavailable) throw new Error("Unavailable");
      return Response.json({ [collection]: [{ id: "one", title: "updated" }, { id: "two" }], nextOffset: null });
    });
    f.render();
    await settle();
    f.render().loadMore();
    await settle();
    const failed = f.render();
    assert.deepEqual(failed.items, [{ id: "one" }]);
    assert.equal(failed.hasMore, true);
    assert.ok(failed.error);
    unavailable = false;
    failed.retry();
    await settle();
    assert.deepEqual(f.render().items, [{ id: "one", title: "updated" }, { id: "two" }]);
    assert.deepEqual(offsets, [0, 200, 200]);
    assert.equal(f.render().hasMore, false);
    f.unmount();
  }
});

test("Les réponses dégradées signalent une couverture incomplète sans inventer des lignes", async () => {
  const f = fixture("missions", async () => Response.json({ missions: [{ id: "real-row" }], nextOffset: null, health: { available: false } }));
  f.render();
  await settle();
  assert.ok(f.render().warning);
  assert.deepEqual(f.render().items, [{ id: "real-row" }]);
  assert.equal(f.render().error, null);
  f.unmount();
});

test("Annulation et verrou de requête empêchent les doubles lectures et réponses après démontage", async () => {
  let calls = 0;
  let signal: AbortSignal | undefined;
  let resolve!: (response: Response) => void;
  const f = fixture("requests", async (_input, init) => {
    calls++;
    signal = init?.signal ?? undefined;
    return new Promise<Response>(done => { resolve = done; });
  });
  f.render();
  f.render().retry();
  assert.equal(calls, 1);
  f.unmount();
  assert.equal(signal?.aborted, true);
  resolve(Response.json({ requests: [{ id: "late" }], nextOffset: null }));
  await settle();
  assert.deepEqual(f.render().items, []);
});

test("Les deux pages distinguent rendu d’erreur et résultat réellement vide sans faux KPI zéro", () => {
  for (const [folder, collection, title] of [["missions", "missions", "Missions"], ["demandes", "requests", "Demandes"]] as const) {
    let error: string | null = "Données indisponibles";
    const exports: { default?: () => ReactNode } = {};
    const operations = new Proxy({}, { get: (_target, key) => {
      if (key === "AdminKpiGrid") return function KpiStub() { return createElement("p", null, "KPI visibles"); };
      if (key === "AdminEmptyState") return function EmptyStub() { return createElement("p", null, "Résultat vide"); };
      if (typeof key === "string" && key.startsWith("Admin")) return function OperationStub() { return createElement("div"); };
      if (key === "normalizeAdminText") return (value: string) => value;
      return [];
    } });
    const container = function ContainerStub({ children }: { children?: ReactNode }) { return createElement("section", null, children); };
    new Function("require", "exports", compile(`(operations)/${folder}/page.tsx`))((name: string) => {
      if (name === "../../useAdminOperationsList") return { useAdminOperationsList: (kind: string) => {
        assert.equal(kind, collection);
        return { items: [], loading: false, error, retry() {}, hasMore: false };
      } };
      if (name === "../../AdminOperations") return operations;
      if (name === "../../adminNavigation") return { buildAdminNavItems: () => [], buildAdminShortcuts: () => [] };
      if (name === "@/components/dashboard") return { DashboardLayout: container, DashboardPanel: container };
      if (name === "@/components/ui") return {
        Button: function ButtonStub({ children, onClick }: { children: ReactNode; onClick: () => void }) { return createElement("button", { onClick }, children); },
        Alert: function AlertStub({ title: text, children, action }: { title: string; children: ReactNode; action: ReactNode }) { return createElement("div", { role: "alert" }, text, children, action); },
      };
      if (name.endsWith(".module.scss")) return { __esModule: true, default: {} };
      return native(name);
    }, exports);
    const failed = renderToStaticMarkup(createElement(exports.default!));
    assert.match(failed, new RegExp(`${title} indisponibles`));
    assert.match(failed, /Réessayer/);
    assert.doesNotMatch(failed, /KPI visibles|Résultat vide/);
    error = null;
    const empty = renderToStaticMarkup(createElement(exports.default!));
    assert.match(empty, /KPI visibles/);
    assert.match(empty, /Résultat vide/);
  }
});
