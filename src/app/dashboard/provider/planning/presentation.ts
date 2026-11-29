export function getPlanningState(interventionCount: number | undefined, failed: boolean) {
  if (failed) {
    return {
      status: "error",
      title: "Impossible de charger le planning",
      message: "Les interventions n’ont pas pu être lues. Réessayez sans quitter le planning.",
    } as const;
  }
  if (interventionCount === undefined) {
    return { status: "loading", message: "Chargement du planning…" } as const;
  }
  if (interventionCount === 0) {
    return {
      status: "empty",
      title: "Planning vide",
      message: "Aucune intervention n’est enregistrée pour le moment.",
    } as const;
  }
  return { status: "ready" } as const;
}

export function formatInterventionCount(count: number) {
  return `${count} intervention${count > 1 ? "s" : ""}`;
}

export function getMonthDates(base: Date) {
  const year = base.getFullYear();
  const month = base.getMonth();
  const first = new Date(year, month, 1);
  const leadingDays = (first.getDay() + 6) % 7;
  const monthDays = new Date(year, month + 1, 0).getDate();
  const cellCount = Math.max(35, Math.ceil((leadingDays + monthDays) / 7) * 7);

  return Array.from({ length: cellCount }, (_, index) => new Date(year, month, 1 - leadingDays + index));
}

export function getPlanningDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function parsePlanningDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return getPlanningDateKey(date) === value ? date : null;
}

export function getWeekDates(base: Date) {
  const monday = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  return Array.from({ length: 7 }, (_, index) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index));
}

export function movePlanningDate(base: Date, view: "week" | "month", direction: -1 | 1) {
  if (view === "week") return new Date(base.getFullYear(), base.getMonth(), base.getDate() + direction * 7);
  const first = new Date(base.getFullYear(), base.getMonth() + direction, 1);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  first.setDate(Math.min(base.getDate(), lastDay));
  return first;
}

export function getInterventionsForDate<T extends { scheduled_start: string | null; scheduled_end?: string | null }>(items: readonly T[], day: Date) {
  const from = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const until = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  return items.filter((item) => {
    const start = Date.parse(item.scheduled_start ?? "");
    const end = Date.parse(item.scheduled_end ?? "");
    return Number.isFinite(start) && (end > start ? start < until && end > from : start >= from && start < until);
  }).sort((a, b) => Date.parse(a.scheduled_start!) - Date.parse(b.scheduled_start!));
}
