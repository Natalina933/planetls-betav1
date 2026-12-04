import type { DraftSuggestionInput, DraftSuggestionResult } from "@/server/messaging/draftSuggestion";
import { MESSAGE_MAX_LENGTH } from "./messagesState";

export interface ConversationItem {
  id: string;
  subject: string | null;
  source: string;
  status: string;
  last_message_preview: string | null;
  last_message_at: string | null;
  counterpart_profile_id: string | null;
  counterpart_name: string;
  unread_count?: number;
}

interface ConversationsListPayload {
  items: ConversationItem[];
  summary: {
    total: number;
    unread: number;
  };
  note: string | null;
}

export interface ConversationMessage {
  id: string;
  sender_profile_id: string;
  body: string;
  created_at: string;
  message_type: string;
}

export interface ConversationDetailResponse {
  conversation: {
    id: string;
    subject: string | null;
    source: string;
    status: string;
    concierge_profile_id: string;
    owner_profile_id: string;
  };
  messages: ConversationMessage[];
  participants: Array<{
    id: string;
    first_name: string | null;
    last_name: string | null;
    username: string | null;
    company_name: string | null;
  }>;
  current_user_id: string;
}

export const getResponseError = async (
  res: Response,
  fallback: string,
): Promise<string> => {
  try {
    const body = await res.json();
    if (typeof body?.error === "string" && body.error.trim()) return body.error;
    return fallback;
  } catch {
    return fallback;
  }
};

export async function fetchConversations(signal?: AbortSignal) {
  const res = await fetch("/api/messages/conversations?role=concierge&limit=80", {
    cache: "no-store",
    signal,
  });

  if (!res.ok) {
    throw new Error(await getResponseError(res, "Erreur chargement conversations"));
  }

  const payload = (await res.json()) as ConversationsListPayload;
  return Array.isArray(payload?.items) ? payload.items : [];
}

export async function fetchConversationDetail(conversationId: string, signal?: AbortSignal) {
  const res = await fetch(`/api/messages/conversations/${conversationId}`, {
    cache: "no-store",
    signal,
  });

  if (!res.ok) {
    throw new Error(await getResponseError(res, "Erreur chargement conversation"));
  }

  return (await res.json()) as ConversationDetailResponse;
}

export async function sendConversationMessage(
  conversationId: string,
  body: string,
  signal?: AbortSignal,
) {
  const res = await fetch(`/api/messages/conversations/${conversationId}`, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body }),
  });

  if (!res.ok) {
    throw new Error(await getResponseError(res, "Erreur envoi message"));
  }
}


export class DraftSuggestionError extends Error {}

export async function fetchDraftSuggestion(input: DraftSuggestionInput, signal: AbortSignal): Promise<DraftSuggestionResult> {
  const response = await fetch("/api/messages/conversations/suggestion", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal,
  });
  if (response.status === 504) throw new DraftSuggestionError("Le délai de génération a été dépassé.");
  if (response.status === 404) throw new DraftSuggestionError("L’assistance est indisponible pour cette conversation.");
  if (response.status === 409) throw new DraftSuggestionError("Cette conversation est fermée à la rédaction assistée.");
  if (response.status === 422) throw new DraftSuggestionError("Retirez les informations sensibles avant de réessayer.");
  if (response.status === 429) throw new DraftSuggestionError("Limite de suggestions atteinte. Réessayez dans un instant.");
  if (!response.ok) throw new DraftSuggestionError("Impossible de générer une suggestion. Réessayez.");

  const result = await response.json() as Partial<DraftSuggestionResult> | null;
  if (!result || typeof result.simulated !== "boolean"
    || result.conversationId !== input.conversationId || result.requestId !== input.requestId
    || result.draftVersion !== input.draftVersion || typeof result.text !== "string"
    || !result.text.trim() || result.text.length > MESSAGE_MAX_LENGTH || !Array.isArray(result.warnings)
    || !result.warnings.every(warning => warning === "context_unavailable" || warning === "simulation_example")) {
    throw new DraftSuggestionError("La suggestion reçue ne correspond pas à la demande.");
  }
  return result as DraftSuggestionResult;
}
