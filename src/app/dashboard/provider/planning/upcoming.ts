import { takeFirst } from "../../shared/collections.ts";

export function isOpenProviderIntervention(status: string | null | undefined) {
  return !["completed", "cancelled", "canceled"].includes((status ?? "").trim().toLowerCase());
}

export function getUpcomingInterventions<T extends { scheduled_start: string | null; status?: string | null }>(
  items: readonly T[],
  now: Date,
  limit = 10,
) {
  const cutoff = now.getTime();
  const scheduled = items.flatMap((item) => {
    const start = Date.parse(item.scheduled_start ?? "");
    return start >= cutoff && isOpenProviderIntervention(item.status) ? [{ item, start }] : [];
  });

  scheduled.sort((a, b) => a.start - b.start);
  return takeFirst(scheduled, limit).map(({ item }) => item);
}
