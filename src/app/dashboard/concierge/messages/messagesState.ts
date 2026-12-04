import type { ConversationDetailResponse, ConversationItem } from "./messagesClient";

export const MESSAGE_MAX_LENGTH = 5000;
export const EMPTY_DRAFT = { text: "", version: 0 };
export type ConversationDraft = Readonly<typeof EMPTY_DRAFT>;

export type DraftRequest = Readonly<{
  conversationId: string;
  requestId: symbol;
  draftVersion: number;
}>;

export function updateConversationDraft(
  drafts: ReadonlyMap<string, ConversationDraft>, conversationId: string, text: string,
) {
  const previous = drafts.get(conversationId) ?? EMPTY_DRAFT;
  return new Map(drafts).set(conversationId, { text, version: previous.version + 1 });
}

export function clearSentDraft(drafts: ReadonlyMap<string, ConversationDraft>, request: DraftRequest) {
  if (drafts.get(request.conversationId)?.version !== request.draftVersion) return drafts;
  return updateConversationDraft(drafts, request.conversationId, "");
}

export function insertSuggestionAtVersion(
  drafts: ReadonlyMap<string, ConversationDraft>, conversationId: string, version: number, text: string,
) {
  const current = drafts.get(conversationId) ?? EMPTY_DRAFT;
  if (current.version !== version || !text.trim() || text.length > MESSAGE_MAX_LENGTH) return drafts;
  return updateConversationDraft(drafts, conversationId, text);
}

export function canShowDraftAssistant(environment: string | undefined, status: string, pilotEnabled = false) {
  return (environment === "test" || pilotEnabled) && status === "open";
}

export function resolveActiveConversationId(
  conversations: ConversationItem[],
  queryConversationId: string,
  currentActiveConversationId: string,
) {
  if (conversations.length === 0) {
    return "";
  }

  if (queryConversationId) {
    const exists = conversations.some((conversation) => conversation.id === queryConversationId);
    if (exists) {
      return queryConversationId;
    }
  }

  if (currentActiveConversationId) {
    const exists = conversations.some(
      (conversation) => conversation.id === currentActiveConversationId,
    );
    if (exists) {
      return currentActiveConversationId;
    }
  }

  return conversations[0].id;
}

export function buildParticipantNameMap(
  activeConversation: ConversationDetailResponse | null,
) {
  const map = new Map<string, string>();

  (activeConversation?.participants ?? []).forEach((participant) => {
    const fullName = `${participant.first_name ?? ""} ${participant.last_name ?? ""}`.trim();
    map.set(
      participant.id,
      fullName || participant.company_name || participant.username || "Contact",
    );
  });

  return map;
}

export function canSendConversationMessage(
  activeConversationId: string,
  draftMessage: string,
  status?: string,
) {
  const content = draftMessage.trim();
  return Boolean(activeConversationId && status !== "closed" && content && content.length <= MESSAGE_MAX_LENGTH);
}
