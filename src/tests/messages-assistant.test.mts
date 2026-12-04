import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import type { DraftSuggestionInput } from "../server/messaging/draftSuggestion";
import type { DraftAssistant } from "../app/dashboard/concierge/messages/DraftAssistant";
import * as messagesState from "../app/dashboard/concierge/messages/messagesState.ts";

const directory = "../app/dashboard/concierge/messages/";
const conversation = "11111111-1111-4111-8111-111111111111";
const another = "22222222-2222-4222-8222-222222222222";
const tick = () => new Promise<void>(resolve => setImmediate(resolve));

function compile(file: string) {
  const source = readFileSync(new URL(directory + file, import.meta.url), "utf8");
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const clientSource = compile("messagesClient.ts");
const assistantSource = compile("DraftAssistant.tsx");
type Node = { type: unknown; props: { children?: unknown } & Record<string, unknown> };
function nodes(tree: unknown): Node[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object" || !("props" in tree)) return [];
  const node = tree as Node;
  return [node, ...nodes(node.props.children)];
}

function harness(initial = "Bonjour.", conversationId = conversation) {
  const state: unknown[] = [];
  const refs: { current: unknown }[] = [];
  const pending: {
    url: string; input: DraftSuggestionInput; signal: AbortSignal; respond: (response: Response) => void;
  }[] = [];
  let stateIndex = 0;
  let refIndex = 0;
  let cleanup: (() => void) | undefined;
  let expire: (() => void) | undefined;
  let nextTimer = 0;
  const timers = new Map<number, () => void>();
  const inserted: string[] = [];
  const client = {};
  const component = {} as { DraftAssistant: typeof DraftAssistant };
  let drafts = messagesState.updateConversationDraft(new Map(), conversationId, initial);

  new Function("require", "exports", "fetch", clientSource)(
    (name: string) => {
      assert.equal(name, "./messagesState");
      return messagesState;
    }, client, (url: string, init: RequestInit) => new Promise<Response>(respond => {
      assert.equal(init.method, "POST");
      pending.push({ url, input: JSON.parse(String(init.body)), signal: init.signal as AbortSignal, respond });
    }),
  );
  const jsx = (type: unknown, props: Node["props"]) => ({ type, props });
  const modules: Record<string, unknown> = {
    react: {
      useState(initialValue: unknown) {
        const index = stateIndex++;
        if (!(index in state)) state[index] = initialValue;
        return [state[index], (value: unknown) => { state[index] = value; }];
      },
      useRef(initialValue: unknown) { return refs[refIndex++] ??= { current: initialValue }; },
      useEffect(effect: () => (() => void)) { cleanup ??= effect(); },
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "react-icons/fi": { FiEdit3: "icon" },
    "./MessagesPage.module.scss": { default: {} },
    "./messagesClient": client,
    "./messagesState": messagesState,
  };
  new Function("require", "exports", "window", "crypto", assistantSource)(
    (name: string) => {
      assert.ok(Object.hasOwn(modules, name), name);
      return modules[name];
    }, component, {
      setTimeout(callback: () => void, delay: number) {
        assert.equal(delay, 5000);
        const timer = ++nextTimer;
        timers.set(timer, callback);
        expire = () => timers.get(timer)?.();
        return timer;
      },
      clearTimeout: (timer: number) => timers.delete(timer),
    }, { randomUUID },
  );

  const currentDraft = () => drafts.get(conversationId)!;
  function render() {
    stateIndex = refIndex = 0;
    const draft = currentDraft();
    return nodes(component.DraftAssistant({
      conversationId, draftText: draft.text, draftVersion: draft.version,
      onInsert(text, version) {
        const updated = messagesState.insertSuggestionAtVersion(drafts, conversationId, version, text);
        if (updated !== drafts) inserted.push(text);
        drafts = new Map(updated);
      },
    }));
  }
  function click(label: string) {
    const button = render().find(node => node.type === "button" && node.props.children === label);
    assert.ok(button, label);
    (button.props.onClick as () => unknown)();
  }
  function success(index: number, overrides = {}) {
    const request = pending[index];
    const { conversationId, requestId, draftVersion } = request.input;
    request.respond(Response.json({
      conversationId, requestId, draftVersion, simulated: true,
      text: "Brouillon simulé.", warnings: ["simulation_example"], ...overrides,
    }));
  }
  return {
    render, click, pending, inserted, currentDraft, success,
    editDraft: (text: string) => { drafts = messagesState.updateConversationDraft(drafts, conversationId, text); },
    expire: () => expire?.(),
    unmount: () => cleanup?.(),
  };
}

test("l’assistant est réservé aux fils ouverts en test et remonte par fil et identité", () => {
  assert.equal(messagesState.canShowDraftAssistant("test", "open"), true);
  for (const environment of ["production", "development", undefined]) {
    assert.equal(messagesState.canShowDraftAssistant(environment, "open"), false);
  }
  assert.equal(messagesState.canShowDraftAssistant("test", "closed"), false);
  assert.equal(messagesState.canShowDraftAssistant("test", "archived"), false);
  const page = readFileSync(new URL(directory + "page.tsx", import.meta.url), "utf8");
  assert.equal(messagesState.canShowDraftAssistant("production", "open", true), true);
  assert.equal(messagesState.canShowDraftAssistant("production", "closed", true), false);
  assert.match(page, /canShowDraftAssistant\(process\.env\.NODE_ENV, activeConversation\.conversation\.status,\s*process\.env\.NEXT_PUBLIC_PLANETLS_AI_PILOT_UI/);
  assert.match(page, /<DraftAssistant key=\{activeConversationId\}/);
  assert.match(page, /status !== "authenticated"/);
  assert.match(page, /<AuthenticatedMessages key=.*session\.user\.id.*session\.user\.role/);
  assert.ok(harness().render().some(node => node.type === "details"));
});

test("les six actions utilisent uniquement l’API de suggestion et indiquent la simulation", async () => {
  const ui = harness();
  const controls = ui.render().filter(node => node.type === "select");
  (controls[0].props.onChange as (event: object) => void)({ target: { value: "friendly" } });
  (controls[1].props.onChange as (event: object) => void)({ target: { value: "en" } });
  for (const [index, [label, action]] of [
    ["Générer une réponse", "reply"], ["Reformuler", "rewrite"], ["Corriger", "correct"], ["Traduire", "translate"],
    ["Raccourcir", "shorten"], ["Développer", "expand"],
  ].entries()) {
    ui.click(label);
    assert.equal(ui.pending[index].url, "/api/messages/conversations/suggestion");
    const request = ui.pending[index].input;
    assert.equal(request.action, action);
    assert.equal(request.tone, "friendly");
    assert.equal(request.targetLanguage, "en");
    assert.equal(request.draftVersion, 1);
    assert.ok(ui.render().some(node => node.props.children === "Génération de la suggestion en cours…"));
    ui.success(index);
    await tick();
    assert.ok(ui.render().some(node => node.props.children === "Suggestion simulée"));
  }
  assert.equal(new Set(ui.pending.map(request => request.input.requestId)).size, 6);
  assert.deepEqual(ui.inserted, []);
});

test("la suggestion est modifiable, insérée à la demande ou ignorée sans envoi", async () => {
  const ui = harness();
  ui.click("Reformuler");
  ui.success(0, { simulated: false });
  await tick();
  assert.ok(ui.render().some(node => node.props.children === "Suggestion IA à relire"));
  const editor = ui.render().find(node => node.type === "textarea")!;
  assert.equal(editor.props.maxLength, 5000);
  (editor.props.onChange as (event: object) => void)({ target: { value: "Retouche de la suggestion." } });
  ui.click("Insérer dans le brouillon");
  assert.deepEqual(ui.inserted, ["Retouche de la suggestion."]);
  ui.click("Corriger");
  ui.success(1);
  await tick();
  ui.click("Ignorer la suggestion");
  assert.equal(ui.currentDraft().text, "Retouche de la suggestion.");
  assert.equal(ui.render().some(node => node.type === "textarea"), false);
  assert.equal(ui.pending.length, 2);
});

test("les retouches de brouillon nécessitent une confirmation sur la version courante", async () => {
  const ui = harness();
  ui.click("Reformuler");
  ui.editDraft("Retouche pendant la génération");
  ui.success(0);
  await tick();
  ui.click("Insérer dans le brouillon");
  assert.equal(ui.currentDraft().text, "Retouche pendant la génération");
  ui.editDraft("Retouche après l’avertissement");
  assert.equal(ui.render().some(node => node.props.children === "Confirmer le remplacement du brouillon"), false);
  const stale = messagesState.updateConversationDraft(new Map(), conversation, "Manuel");
  assert.equal(messagesState.insertSuggestionAtVersion(stale, conversation, 0, "Suggestion"), stale);
  ui.click("Insérer dans le brouillon");
  ui.click("Confirmer le remplacement du brouillon");
  assert.equal(ui.currentDraft().text, "Brouillon simulé.");
});

test("le verrou ignore le double clic et une réponse tardive de l’ancien fil", async () => {
  const ui = harness();
  ui.click("Générer une réponse");
  ui.click("Reformuler");
  assert.equal(ui.pending.length, 1);
  ui.unmount();
  assert.equal(ui.pending[0].signal.aborted, true);
  const next = harness("Autre fil", another);
  next.render();
  ui.success(0);
  await tick();
  assert.deepEqual(ui.inserted, []);
  assert.equal(next.render().some(node => node.type === "textarea"), false);
  assert.equal(next.currentDraft().text, "Autre fil");
});

test("une réponse mal corrélée ou trop longue est refusée", async () => {
  for (const overrides of [
    { conversationId: another }, { requestId: randomUUID() }, { draftVersion: 999 },
    { text: "x".repeat(5001) },
  ]) {
    const ui = harness();
    ui.click("Générer une réponse");
    ui.success(0, overrides);
    await tick();
    assert.ok(ui.render().some(node => node.props.role === "alert"));
    assert.equal(ui.render().some(node => node.type === "textarea"), false);
  }
});

test("erreurs, délais serveur et client, puis nouvelle demande sans réutiliser l’ancienne réponse", async () => {
  const ui = harness();
  for (const [index, status] of [503, 504].entries()) {
    ui.click("Générer une réponse");
    ui.pending[index].respond(new Response(null, { status }));
    await tick();
    assert.match(String(ui.render().find(node => node.props.role === "alert")?.props.children), status === 504 ? /délai/ : /Impossible/);
  }
  ui.click("Générer une réponse");
  ui.expire();
  assert.equal(ui.pending[2].signal.aborted, true);
  assert.match(String(ui.render().find(node => node.props.role === "alert")?.props.children), /délai/);
  ui.click("Générer une réponse");
  ui.success(2, { text: "Réponse périmée." });
  ui.success(3, { text: "Réponse courante." });
  await tick();
  ui.click("Insérer dans le brouillon");
  assert.deepEqual(ui.inserted, ["Réponse courante."]);
});

test("le composeur refuse une entrée ou une insertion dépassant 5 000 caractères", async () => {
  const ui = harness("x".repeat(5001));
  ui.click("Générer une réponse");
  assert.equal(ui.pending.length, 0);
  ui.editDraft("x".repeat(5000));
  ui.click("Reformuler");
  assert.equal(ui.pending[0].input.text.length, 5000);
  ui.success(0, { text: "y".repeat(5000) });
  await tick();
  ui.click("Insérer dans le brouillon");
  assert.equal(ui.currentDraft().text.length, 5000);
  assert.equal(ui.inserted.length, 1);
});
