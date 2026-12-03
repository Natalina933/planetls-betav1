"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type ConversationDetailResponse,
  type ConversationItem,
  fetchConversationDetail,
  fetchConversations,
  sendConversationMessage,
} from "./messagesClient";
import {
  buildParticipantNameMap,
  canSendConversationMessage,
  clearSentDraft,
  type ConversationDraft,
  type DraftRequest,
  EMPTY_DRAFT,
  insertSuggestionAtVersion,
  resolveActiveConversationId,
  updateConversationDraft,
} from "./messagesState";
import { conciergeApiError } from "../conciergeFeedback";

type Feedback = { error?: string; success?: string };

function describeError(fallback: string, error: unknown) {
  return error instanceof Error ? conciergeApiError(fallback, error.message) : conciergeApiError(fallback);
}

export function useConciergeMessages({ queryConversationId }: { queryConversationId: string }) {
  const [loading, setLoading] = useState(true);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [selection, setSelection] = useState<{ query: string; id: string } | null>(null);
  const preferredId = selection?.query === queryConversationId ? selection.id : queryConversationId;
  const activeConversationId = resolveActiveConversationId(conversations, preferredId, "");

  const [detail, setDetail] = useState<{
    id: string; value: ConversationDetailResponse | null; error?: string;
  } | null>(null);
  const currentDetail = detail?.id === activeConversationId ? detail : null;
  const activeConversation = currentDetail?.value ?? null;
  const [detailRevisions, setDetailRevisions] = useState(new Map<string, number>());
  const detailRevision = detailRevisions.get(activeConversationId) ?? 0;
  const [drafts, setDrafts] = useState<ReadonlyMap<string, ConversationDraft>>(new Map());
  const draft = drafts.get(activeConversationId) ?? EMPTY_DRAFT;
  const [feedback, setFeedback] = useState(new Map<string, Feedback>());
  const activeFeedback = feedback.get(activeConversationId);
  const [pendingSends, setPendingSends] = useState(new Set<string>());
  const sendRequests = useRef(new Map<string, { requestId: symbol; controller: AbortController }>());
  const listRequest = useRef<AbortController | null>(null);

  const loadConversations = useCallback(async () => {
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    setListLoading(true);
    setListError(null);
    try {
      const items = await fetchConversations(controller.signal);
      if (!controller.signal.aborted) setConversations(items);
    } catch (error) {
      if (!controller.signal.aborted) setListError(describeError("Impossible de charger les conversations.", error));
    } finally {
      if (!controller.signal.aborted) {
        setListLoading(false);
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const sends = sendRequests.current;
    void loadConversations();
    return () => {
      listRequest.current?.abort();
      for (const { controller } of sends.values()) controller.abort();
      sends.clear();
    };
  }, [loadConversations]);

  useEffect(() => {
    if (!activeConversationId) return;
    const controller = new AbortController();
    void fetchConversationDetail(activeConversationId, controller.signal).then(value => {
      if (controller.signal.aborted) return;
      if (value.conversation.id !== activeConversationId) throw new Error("Conversation reçue incohérente.");
      setDetail({ id: activeConversationId, value });
    }).catch(error => {
      if (!controller.signal.aborted) {
        setDetail({ id: activeConversationId, value: null, error: describeError("Impossible de charger cette conversation.", error) });
      }
    });
    return () => controller.abort();
  }, [activeConversationId, detailRevision]);

  const refreshDetail = useCallback((id: string) => {
    setDetailRevisions(previous => new Map(previous).set(id, (previous.get(id) ?? 0) + 1));
  }, []);

  const canSend = Boolean(activeConversation &&
    canSendConversationMessage(activeConversationId, draft.text, activeConversation.conversation.status));

  async function sendMessage() {
    if (!canSend || sendRequests.current.has(activeConversationId)) return;
    const request: DraftRequest = {
      conversationId: activeConversationId, requestId: Symbol(), draftVersion: draft.version,
    };
    const id = request.conversationId;
    const controller = new AbortController();
    sendRequests.current.set(id, { requestId: request.requestId, controller });
    const isCurrentRequest = () => !controller.signal.aborted && sendRequests.current.get(id)?.requestId === request.requestId;
    setPendingSends(previous => new Set(previous).add(id));
    setFeedback(previous => new Map(previous).set(id, {}));
    try {
      await sendConversationMessage(id, draft.text.trim(), controller.signal);
      if (!isCurrentRequest()) return;
      setDrafts(previous => clearSentDraft(previous, request));
      refreshDetail(id);
      void loadConversations();
      setFeedback(previous => new Map(previous).set(id, { success: "Message envoyé." }));
    } catch (error) {
      if (isCurrentRequest()) {
        setFeedback(previous => new Map(previous).set(id, { error: describeError("Impossible d'envoyer votre message.", error) }));
      }
    } finally {
      if (isCurrentRequest()) {
        sendRequests.current.delete(id);
        setPendingSends(previous => {
          const next = new Set(previous);
          next.delete(id);
          return next;
        });
      }
    }
  }

  useEffect(() => {
    if (!activeFeedback?.success) return;
    const timeout = window.setTimeout(() => setFeedback(previous => {
      if (previous.get(activeConversationId) !== activeFeedback) return previous;
      const next = new Map(previous);
      next.delete(activeConversationId);
      return next;
    }), 2500);
    return () => window.clearTimeout(timeout);
  }, [activeConversationId, activeFeedback]);

  const participantNameById = useMemo(() => buildParticipantNameMap(activeConversation), [activeConversation]);

  return {
    loading,
    listLoading,
    detailLoading: Boolean(activeConversationId && !currentDetail),
    errorMsg: activeFeedback?.error ?? currentDetail?.error ?? listError,
    successMsg: activeFeedback?.success,
    conversations,
    activeConversationId,
    activeConversation,
    draftMessage: draft.text,
    draftVersion: draft.version,
    sending: pendingSends.has(activeConversationId),
    participantNameById,
    canSend,
    setActiveConversationId: (id: string) => setSelection({ query: queryConversationId, id }),
    setDraftMessage: (text: string) => {
      if (activeConversationId) setDrafts(previous => updateConversationDraft(previous, activeConversationId, text));
    },
    insertSuggestion: (text: string, expectedVersion: number) => {
      if (activeConversation?.conversation.status !== "open") return;
      setDrafts(previous => insertSuggestionAtVersion(previous, activeConversationId, expectedVersion, text));
    },
    sendMessage,
    reload: () => {
      setFeedback(previous => new Map(previous).set(activeConversationId, {}));
      if (activeConversationId) refreshDetail(activeConversationId);
      void loadConversations();
    },
  };
}
