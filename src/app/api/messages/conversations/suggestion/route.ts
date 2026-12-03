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
  return null;
}

async function suggest(request: Request, signal: AbortSignal) {
  const session = await auth();
  signal.throwIfAborted();
  if (!session?.user?.id) return respond({ error: "Non authentifié." }, 401);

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
  const accessDenied = await checkAccess(session.user.id, conversationId, signal);
  if (accessDenied) return accessDenied;
  if (containsRestrictedText(input.text)) {
    return respond({ error: "Retirez les informations sensibles avant de demander une suggestion." }, 422);
  }

  let rawSuggestion: unknown;
  try {
    rawSuggestion = await simulatedDraftProvider.suggest(input, DRAFT_POLICY, signal);
  } catch {
    signal.throwIfAborted();
    return respond({ error: "Suggestion indisponible." }, 502);
  }
  signal.throwIfAborted();
  const suggestion = suggestionOutputSchema.safeParse(rawSuggestion);
  if (!suggestion.success || containsRestrictedText(suggestion.data.text)) {
    return respond({ error: "Suggestion invalide." }, 502);
  }
  const accessRevoked = await checkAccess(session.user.id, conversationId, signal);
  if (accessRevoked) return accessRevoked;
  return respond({ conversationId, requestId, draftVersion, simulated: true, ...suggestion.data });
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "test") return respond({ error: "Fonctionnalité indisponible." }, 404);

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<Response>(resolve => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(respond({ error: "Le délai de génération a été dépassé." }, 504));
      }, DEADLINE_MS);
    });
    return await Promise.race([timeout, suggest(request, controller.signal)]);
  } catch {
    return controller.signal.aborted
      ? respond({ error: "Le délai de génération a été dépassé." }, 504)
      : respond({ error: "Vérification de la suggestion indisponible." }, 503);
  } finally {
    clearTimeout(timer);
  }
}
