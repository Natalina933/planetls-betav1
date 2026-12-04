import { auth } from "@/server/auth/authOptions";
import { resolvePrincipalRights } from "@/server/auth/principalRights";
import { db } from "@/app/lib/dbServer";
import {
  containsRestrictedText,
  DRAFT_POLICY,
  draftSuggestionSchema,
  simulatedDraftProvider,
  suggestionOutputSchema,
} from "@/server/messaging/draftSuggestion";
import { acquireDraftSlot, createDraftProvider, getDraftPilot } from "@/server/messaging/draftSuggestionPilot";
import type { DraftSuggestionProvider } from "@/server/messaging/draftSuggestion";

const DEADLINE_MS = 2000;

function respond(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function checkAccess(principalId: string, conversationId: string, signal: AbortSignal) {
  const rights = await resolvePrincipalRights({ principalProfileId: principalId });
  signal.throwIfAborted();
  if (!rights.ok) {
    return rights.kind === "unavailable"
      ? respond({ error: "Vérification des droits indisponible." }, 503)
      : respond({ error: "Accès refusé." }, 403);
  }
  if (rights.context.role !== "concierge" && rights.context.role !== "concierge_pro") {
    return respond({ error: "Accès refusé." }, 403);
  }

  const { data, error } = await db.from("contact_conversations").select("id,concierge_profile_id,status")
    .eq("id", conversationId)
    .eq("concierge_profile_id", rights.context.principalProfileId)
    .abortSignal(signal)
    .maybeSingle();
  signal.throwIfAborted();
  if (error) return respond({ error: "Vérification de la conversation indisponible." }, 503);
  if (!data || data.id !== conversationId.toLowerCase() || data.concierge_profile_id !== rights.context.principalProfileId) {
    return respond({ error: "Conversation introuvable." }, 404);
  }
  if (data.status !== "open") return respond({ error: "Conversation fermée à la rédaction assistée." }, 409);
  return rights.context.principalProfileId;
}

async function loadReplyContext(conversationId: string, tenant: string, limit: number, signal: AbortSignal) {
  if (!limit) return [];
  const { data, error } = await db.from("contact_messages")
    .select("body,sender_profile_id,contact_conversations!inner(owner_profile_id)")
    .eq("conversation_id", conversationId)
    .eq("contact_conversations.concierge_profile_id", tenant)
    .eq("contact_conversations.status", "open")
    .eq("message_type", "text")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit)
    .abortSignal(signal);
  signal.throwIfAborted();
  if (error || !data) throw new Error("Contexte indisponible");
  return data.reverse().flatMap(message => {
    const owner = message.contact_conversations?.owner_profile_id;
    if (!owner || (message.sender_profile_id !== owner && message.sender_profile_id !== tenant)
      || containsRestrictedText(message.body)) return [];
    return [{
      author: message.sender_profile_id === tenant ? "concierge" as const : "recipient" as const,
      text: message.body.slice(0, 1000),
    }];
  });
}

async function suggest(request: Request, signal: AbortSignal, pilot: ReturnType<typeof getDraftPilot>) {
  const session = await auth();
  signal.throwIfAborted();
  if (!session?.user?.id) return respond({ error: "Non authentifié." }, 401);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return respond({ error: "Demande de suggestion invalide." }, 415);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return respond({ error: "Demande de suggestion invalide." }, 400);
  }
  signal.throwIfAborted();
  const parsed = draftSuggestionSchema.safeParse(body);
  if (!parsed.success) return respond({ error: "Demande de suggestion invalide." }, 400);
  const { conversationId, requestId, draftVersion, ...input } = parsed.data;
  const tenant = await checkAccess(session.user.id, conversationId, signal);
  if (typeof tenant !== "string") return tenant;
  if (pilot && !pilot.profiles.has(tenant.toLowerCase())) return respond({ error: "Fonctionnalité indisponible." }, 404);
  if (containsRestrictedText(input.text)) {
    return respond({ error: "Retirez les informations sensibles avant de demander une suggestion." }, 422);
  }

  const provider = pilot ? createDraftProvider(pilot) : simulatedDraftProvider;
  if (!provider) return respond({ error: "Assistance indisponible." }, 503);
  const release = pilot && acquireDraftSlot(pilot, session.user.id, tenant, requestId.toLowerCase());
  if (pilot && !release) return respond({ error: "Trop de demandes de suggestion." }, 429);

  let rawSuggestion: unknown;
  try {
    let providerInput: Parameters<DraftSuggestionProvider["suggest"]>[0] = input;
    if (pilot) {
      providerInput = { ...input, recipient: "owner" };
      if (input.action === "reply") {
        const messages = await loadReplyContext(conversationId, tenant, pilot.contextMessages, signal);
        providerInput = { ...providerInput, text: "", messages };
      }
    }
    signal.throwIfAborted();
    rawSuggestion = await provider.suggest(providerInput, DRAFT_POLICY, signal);
  } catch {
    signal.throwIfAborted();
    return respond({ error: "Suggestion indisponible." }, 502);
  } finally {
    release?.();
  }
  signal.throwIfAborted();
  const suggestion = suggestionOutputSchema.safeParse(rawSuggestion);
  if (!suggestion.success || containsRestrictedText(suggestion.data.text)) {
    return respond({ error: "Suggestion invalide." }, 502);
  }
  const accessRevoked = await checkAccess(session.user.id, conversationId, signal);
  if (typeof accessRevoked !== "string") return accessRevoked;
  return respond({ conversationId, requestId, draftVersion, simulated: !pilot, ...suggestion.data });
}

export async function POST(request: Request) {
  const pilot = getDraftPilot();
  if (!pilot && process.env.NODE_ENV !== "test") return respond({ error: "Fonctionnalité indisponible." }, 404);

  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, request.signal]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<Response>(resolve => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(respond({ error: "Le délai de génération a été dépassé." }, 504));
      }, pilot?.timeout ?? DEADLINE_MS);
    });
    return await Promise.race([timeout, suggest(request, signal, pilot)]);
  } catch {
    return controller.signal.aborted
      ? respond({ error: "Le délai de génération a été dépassé." }, 504)
      : respond({ error: "Vérification de la suggestion indisponible." }, 503);
  } finally {
    clearTimeout(timer);
  }
}
