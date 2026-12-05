"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Shared transport for the two operational lists; authorization stays on the API. */
export function useAdminOperationsList<T extends { id: string }>(collection: "requests" | "missions") {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const active = useRef<AbortController | null>(null);
  const attemptedOffset = useRef(0);

  const load = useCallback(async (offset: number) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    attemptedOffset.current = offset;
    let message = "Impossible de charger les opérations Administration. Réessayez dans un instant.";
    try {
      const response = await fetch(`/api/admin/operations?limit=200&offset=${offset}`, {
        cache: "no-store", signal: controller.signal,
      });
      if (!response.ok) {
        if (response.status === 401) message = "Votre session a expiré. Reconnectez-vous pour consulter les opérations.";
        if (response.status === 403) message = "Accès refusé aux opérations Administration.";
        if (response.status === 503) message = "Les données ou la vérification des droits Administration sont indisponibles.";
        throw new Error("Unavailable operations");
      }
      const payload: unknown = await response.json();
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Invalid response");
      const data = payload as Record<string, unknown>;
      const rows = data[collection];
      const cursor = data.nextOffset;
      if (!Array.isArray(rows) || rows.some(row => !row || typeof row !== "object" || typeof row.id !== "string") ||
          (cursor !== null && (typeof cursor !== "number" || !Number.isSafeInteger(cursor) || cursor <= offset))) {
        throw new Error("Invalid operations page");
      }
      if (controller.signal.aborted) return;
      setError(null);
      setItems(current => offset === 0 ? rows as T[] :
        Array.from(new Map([...current, ...rows as T[]].map(row => [row.id, row])).values()));
      setNextOffset(cursor as number | null);
      const health = data.health as { available?: unknown } | null | undefined;
      setWarning(health?.available === false ? "Certaines sources sont indisponibles. Les résultats et les indicateurs peuvent être incomplets." : null);
    } catch {
      if (!controller.signal.aborted) setError(message);
    } finally {
      if (active.current === controller) {
        active.current = null;
        if (!controller.signal.aborted) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    }
  }, [collection]);

  useEffect(() => {
    let mounted = true;
    // Let cleanup cancel initial I/O, including the first Strict Mode setup.
    queueMicrotask(() => { if (mounted) void load(0); });
    return () => { mounted = false; active.current?.abort(); active.current = null; };
  }, [load]);

  function start(offset: number) {
    if (active.current) return;
    setError(null);
    if (offset === 0) setLoading(true);
    else setLoadingMore(true);
    void load(offset);
  }

  return {
    items, loading, loadingMore, error, warning, hasMore: nextOffset !== null,
    retry: () => start(attemptedOffset.current),
    loadMore: () => { if (nextOffset !== null) start(nextOffset); },
  };
}
