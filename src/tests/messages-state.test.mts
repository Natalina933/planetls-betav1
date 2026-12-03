import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as messagesState from "../app/dashboard/concierge/messages/messagesState.ts";
import type { useConciergeMessages } from "../app/dashboard/concierge/messages/useConciergeMessages.ts";

import {
  buildParticipantNameMap,
  canSendConversationMessage,
  resolveActiveConversationId,
} from "../app/dashboard/concierge/messages/messagesState.ts";
import type {
  ConversationDetailResponse,
  ConversationItem,
} from "../app/dashboard/concierge/messages/messagesClient.ts";

const conversations: ConversationItem[] = [
  {
    id: "conv-1",
    subject: "Premier sujet",
    source: "search",
    status: "open",
    last_message_preview: "Bonjour",
    last_message_at: "2026-02-28T12:00:00.000Z",
    counterpart_profile_id: "owner-1",
    counterpart_name: "Alice Martin",
  },
  {
    id: "conv-2",
    subject: "Deuxieme sujet",
    source: "search",
    status: "open",
    last_message_preview: "Merci",
    last_message_at: "2026-02-28T13:00:00.000Z",
    counterpart_profile_id: "owner-2",
    counterpart_name: "Bob Durand",
  },
];

const detail: ConversationDetailResponse = {
  conversation: {
    id: "conv-1",
    subject: "Premier sujet",
    source: "search",
    status: "open",
    concierge_profile_id: "concierge-1",
    owner_profile_id: "owner-1",
  },
  messages: [],
  participants: [
    {
      id: "concierge-1",
      first_name: "Nathalie",
      last_name: "Charbonnel",
      username: "ncharbonnel",
      company_name: null,
    },
    {
      id: "owner-1",
      first_name: null,
      last_name: null,
      username: null,
      company_name: "SCI Centre Ville",
    },
  ],
  current_user_id: "concierge-1",
};

test("resolveActiveConversationId prioritizes query id when valid", () => {
  assert.equal(resolveActiveConversationId(conversations, "conv-2", ""), "conv-2");
});

test("resolveActiveConversationId falls back to current or first conversation", () => {
  assert.equal(resolveActiveConversationId(conversations, "", "conv-1"), "conv-1");
  assert.equal(resolveActiveConversationId(conversations, "", "unknown"), "conv-1");
  assert.equal(resolveActiveConversationId([], "", ""), "");
});

test("buildParticipantNameMap prefers full name then company name", () => {
  const participantMap = buildParticipantNameMap(detail);

  assert.equal(participantMap.get("concierge-1"), "Nathalie Charbonnel");
  assert.equal(participantMap.get("owner-1"), "SCI Centre Ville");
});

test("canSendConversationMessage requires conversation id and non-empty draft", () => {
  assert.equal(canSendConversationMessage("conv-1", "Bonjour"), true);
  assert.equal(canSendConversationMessage("", "Bonjour"), false);
  assert.equal(canSendConversationMessage("conv-1", "   "), false);
  assert.equal(canSendConversationMessage("conv-1", "x".repeat(5000), "open"), true);
  assert.equal(canSendConversationMessage("conv-1", "x".repeat(5001), "open"), false);
  assert.equal(canSendConversationMessage("conv-1", "Bonjour", "closed"), false);
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const result = new Promise<T>((success, failure) => { resolve = success; reject = failure; });
  return { result, resolve, reject };
}

const hookSource = ts.transpileModule(
  readFileSync(new URL("../app/dashboard/concierge/messages/useConciergeMessages.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

function composerHarness(closed = false) {
  const states: unknown[] = [];
  const effects: { dependencies: unknown[]; cleanup?: () => void }[] = [];
  const refs: { current: unknown }[] = [];
  const callbacks: { dependencies: unknown[]; callback: unknown }[] = [];
  const reads: (ReturnType<typeof deferred<ConversationDetailResponse>> & { id: string; signal: AbortSignal })[] = [];
  const sends: (ReturnType<typeof deferred<void>> & { id: string; text: string; signal: AbortSignal })[] = [];
  let stateIndex = 0;
  let effectIndex = 0;
  let refIndex = 0;
  let callbackIndex = 0;
  let pending: (() => void)[] = [];
  const exports = {} as { useConciergeMessages: typeof useConciergeMessages };
  new Function("require", "exports", "window", hookSource)((name: string) => {
    if (name === "react") return {
      useState(initial: unknown) {
        const index = stateIndex++;
        if (!(index in states)) states[index] = initial;
        return [states[index], (next: unknown) => { states[index] = typeof next === "function" ? next(states[index]) : next; }];
      },
      useRef(initial: unknown) {
        const index = refIndex++;
        return refs[index] ??= { current: initial };
      },
      useMemo: (callback: () => unknown) => callback(),
      useCallback(callback: unknown, dependencies: unknown[]) {
        const index = callbackIndex++;
        const previous = callbacks[index];
        if (previous && dependencies.every((item, i) => Object.is(item, previous.dependencies[i]))) return previous.callback;
        callbacks[index] = { callback, dependencies };
        return callback;
      },
      useEffect(effect: () => (() => void) | undefined, dependencies: unknown[]) {
        const index = effectIndex++;
        const previous = effects[index];
        if (previous && dependencies.every((item, i) => Object.is(item, previous.dependencies[i]))) return;
        pending.push(() => {
          previous?.cleanup?.();
          effects[index] = { dependencies, cleanup: effect() };
        });
      },
    };
    if (name === "./messagesState") return messagesState;
    if (name === "../conciergeFeedback") return { conciergeApiError: (message: string) => message };
    if (name === "./messagesClient") return {
      fetchConversations: async () => conversations,
      fetchConversationDetail(id: string, signal: AbortSignal) {
        const request = { ...deferred<ConversationDetailResponse>(), id, signal };
        reads.push(request);
        return request.result;
      },
      sendConversationMessage(id: string, text: string, signal: AbortSignal) {
        const request = { ...deferred<void>(), id, text, signal };
        sends.push(request);
        return request.result;
      },
    };
    throw new Error(`Import inattendu : ${name}`);
  }, exports, { setTimeout: () => 1, clearTimeout() {} });
  function render() {
    stateIndex = effectIndex = refIndex = callbackIndex = 0;
    pending = [];
    const value = exports.useConciergeMessages({ queryConversationId: "" });
    for (const effect of pending) effect();
    return value;
  }
  async function resolveRead(index: number) {
    const request = reads[index];
    request.resolve({ ...detail, conversation: { ...detail.conversation, id: request.id, status: closed ? "closed" : "open" } });
    await request.result;
    return render();
  }
  async function start() {
    render();
    await Promise.resolve();
    render();
    return resolveRead(0);
  }
  return { start, render, reads, sends, resolveRead, unmount: () => effects.forEach(effect => effect.cleanup?.()) };
}

test("les brouillons restent isolés au changement de fil et au retour", async () => {
  const ui = composerHarness();
  let view = await ui.start();
  view.setDraftMessage("Brouillon du premier fil");
  ui.render().setActiveConversationId("conv-2");
  view = ui.render();
  assert.equal(view.draftMessage, "");
  view.setDraftMessage("Brouillon du second fil");
  ui.render().setActiveConversationId("conv-1");
  view = ui.render();
  assert.equal(view.draftMessage, "Brouillon du premier fil");
  view.setActiveConversationId("conv-2");
  assert.equal(ui.render().draftMessage, "Brouillon du second fil");
});

test("une réponse de détail tardive ne remplace ni le fil actif ni son historique", async () => {
  const ui = composerHarness();
  ui.render();
  await Promise.resolve();
  ui.render().setActiveConversationId("conv-2");
  ui.render();
  assert.equal(ui.reads[0].signal.aborted, true);
  await ui.resolveRead(1);
  const view = await ui.resolveRead(0);
  assert.equal(view.activeConversationId, "conv-2");
  assert.equal(view.activeConversation?.conversation.id, "conv-2");
});

test("le double envoi est bloqué et la réussite efface seulement le brouillon envoyé", async () => {
  const ui = composerHarness();
  (await ui.start()).setDraftMessage(" Premier message ");
  const first = ui.render();
  const sending = first.sendMessage();
  await first.sendMessage();
  assert.deepEqual(ui.sends.map(({ id, text }) => [id, text]), [["conv-1", "Premier message"]]);
  first.setActiveConversationId("conv-2");
  ui.render().setDraftMessage("Second brouillon");
  ui.sends[0].resolve();
  await sending;
  const second = ui.render();
  assert.equal(second.draftMessage, "Second brouillon");
  assert.equal(second.successMsg, undefined);
  assert.deepEqual(ui.reads.map(request => request.id), ["conv-1", "conv-2"]);
  second.setActiveConversationId("conv-1");
  assert.equal(ui.render().draftMessage, "");
});

test("une retouche est conservée après réussite et un échec laisse le brouillon intact", async () => {
  const ui = composerHarness();
  (await ui.start()).setDraftMessage("Texte initial");
  let view = ui.render();
  const sending = view.sendMessage();
  view.setDraftMessage("Texte retouché");
  view.setDraftMessage("Texte initial");
  ui.sends[0].resolve();
  await sending;
  view = ui.render();
  assert.equal(view.draftMessage, "Texte initial");
  const failing = view.sendMessage();
  ui.sends[1].reject(new Error("Transport indisponible"));
  await failing;
  view = ui.render();
  assert.equal(view.draftMessage, "Texte initial");
  assert.equal(view.sending, false);
  assert.match(view.errorMsg ?? "", /Impossible d'envoyer/);
});

test("le démontage de la session annule les requêtes et la nouvelle instance repart sans brouillon", async () => {
  const ui = composerHarness();
  (await ui.start()).setDraftMessage("Texte réservé à la session précédente");
  const sending = ui.render().sendMessage();
  ui.unmount();
  assert.equal(ui.sends[0].signal.aborted, true);
  const next = composerHarness();
  await next.start();
  ui.sends[0].resolve();
  await sending;
  assert.equal(next.render().draftMessage, "");
  assert.equal(next.render().successMsg, undefined);
  const page = readFileSync(new URL("../app/dashboard/concierge/messages/page.tsx", import.meta.url), "utf8");
  assert.match(page, /status !== "authenticated"/);
  assert.match(page, /<AuthenticatedMessages key=.*session\.user\.id.*session\.user\.role/);
});

test("le composeur ne déclenche aucun POST sur une conversation fermée", async () => {
  const ui = composerHarness(true);
  (await ui.start()).setDraftMessage("Brouillon");
  const view = ui.render();
  assert.equal(view.canSend, false);
  await view.sendMessage();
  assert.equal(ui.sends.length, 0);
  assert.equal(ui.render().draftMessage, "Brouillon");
});
