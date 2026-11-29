"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getProviderInterventionHref } from "../interventionLinks";
import WorkflowStatusBadge from "@/app/components/ui/WorkflowStatusBadge/WorkflowStatusBadge";
import { formatDateValue } from "@/app/utils/formatters";
import { AsyncState, Button, ButtonLink, Input, TabButton } from "@/components/ui";
import { DashboardSectionShell } from "@/components/dashboard";
import { useTheme } from "@/app/providers/ThemeProvider";
import styles from "../ProviderCrudPage.module.scss";
import planningStyles from "./Planning.module.scss";
import { getUpcomingInterventions, isOpenProviderIntervention } from "./upcoming";
import {
  formatInterventionCount, getInterventionsForDate, getMonthDates, getPlanningDateKey,
  getPlanningState, getWeekDates, movePlanningDate, parsePlanningDate,
} from "./presentation";

const WEEK_DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
type ProviderIntervention = {
  id: string; title: string; status: string | null; priority: string | null;
  scheduled_start: string | null; scheduled_end: string | null; location_label: string | null;
};
type ProviderInterventionsPayload = {
  items: ProviderIntervention[];
  interventions_schema_ready?: boolean;
  summary: { total: number; in_progress: number; pending: number; completed: number };
};
const dateLabel = (date: Date) => formatDateValue(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

function InterventionCard({ item }: { item: ProviderIntervention }) {
  return <article className={`${styles.itemCard} ${planningStyles.eventCard}`}>
    <div className={styles.itemHead}>
      <h3><Link href={getProviderInterventionHref(item.id)} className={styles.weekEventTitle}>{item.title}</Link></h3>
      <WorkflowStatusBadge value={item.status || "pending"} />
    </div>
    <p>{item.location_label || "Lieu à confirmer"}</p>
    <div className={planningStyles.eventDates}>
      <span>Début · {formatDateValue(item.scheduled_start, { emptyLabel: "Non planifié", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
      <span>Fin · {formatDateValue(item.scheduled_end, { emptyLabel: "Non planifiée", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
    </div>
    <WorkflowStatusBadge value={item.priority || "normal"} />
  </article>;
}

export default function ProviderPlanningPage() {
  const { theme } = useTheme();
  const [data, setData] = useState<ProviderInterventionsPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const [requestTick, setRequestTick] = useState(0);
  const [viewMode, setViewMode] = useState<"list" | "week" | "month">("list");
  const [selectedDate, setSelectedDate] = useState(() => new Date());

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    async function loadData() {
      try {
        const response = await fetch("/api/provider/interventions", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Impossible de charger le planning.");
        const payload = (await response.json()) as ProviderInterventionsPayload;
        if (payload.interventions_schema_ready === false) {
          throw new Error("Planning indisponible.");
        }
        if (!Array.isArray(payload.items) || !payload.summary) throw new Error("Planning invalide.");
        if (!cancelled) setData(payload);
      } catch {
        if (!cancelled) setFailed(true);
      }
    }
    void loadData();
    return () => { cancelled = true; controller.abort(); };
  }, [requestTick]);

  const retry = () => { setData(null); setFailed(false); setRequestTick((tick) => tick + 1); };
  const items = data?.items ?? [];
  const allUpcoming = getUpcomingInterventions(items, new Date(), items.length);
  const upcoming = allUpcoming.slice(0, 10);
  const unscheduled = items.filter((item) => !Number.isFinite(Date.parse(item.scheduled_start ?? "")) && isOpenProviderIntervention(item.status));
  const planningState = getPlanningState(data?.items.length, failed);
  const available = data !== null && !failed;
  const selectedKey = getPlanningDateKey(selectedDate);
  const todayKey = getPlanningDateKey(new Date());
  const todayCount = getInterventionsForDate(items, new Date()).length;
  const weekBuckets = useMemo(() => getWeekDates(selectedDate).map((date) => ({ date, events: getInterventionsForDate(data?.items ?? [], date) })), [data, selectedDate]);
  const monthCells = useMemo(() => getMonthDates(selectedDate).map((date) => ({ date, events: getInterventionsForDate(data?.items ?? [], date) })), [data, selectedDate]);
  const selectedEvents = getInterventionsForDate(items, selectedDate);
  const period = viewMode === "month"
    ? formatDateValue(selectedDate, { month: "long", year: "numeric" })
    : `Du ${formatDateValue(weekBuckets[0].date, { day: "numeric", month: "long", year: "numeric" })} au ${formatDateValue(weekBuckets[6].date, { day: "numeric", month: "long", year: "numeric" })}`;

  return <div className={planningStyles.workspace} data-dashboard-theme="artisan-planning" data-theme={theme}><DashboardSectionShell persona="artisan" title="Planning des interventions"
    subtitle="Retrouvez vos créneaux et ouvrez les fiches de vos interventions."
  >
    <div className={`${styles.page} ${planningStyles.planning}`}>
      {planningState.status !== "ready" ? <AsyncState loadingPresentation="text" state={planningState.status === "error" ? { ...planningState, action: <Button variant="outline" onClick={retry}>Réessayer</Button> } : planningState}>{null}</AsyncState> : null}
      {available ? <>
        <div className={`${styles.metrics} ${planningStyles.summary}`} aria-label="Indicateurs du planning">
          <span>{formatInterventionCount(data.summary.total)}</span><span>{todayCount} aujourd’hui</span><span>{data.summary.in_progress} en cours</span>
        </div>
        <nav className={styles.formActions} aria-label="Actions du planning">
          <ButtonLink href="/dashboard/provider/interventions" variant="outline" size="compact">Voir les interventions</ButtonLink>
          <ButtonLink href="/dashboard/provider/alertes" variant="outline" size="compact">Voir les alertes</ButtonLink>
        </nav>
        <div className={`${styles.counterRow} ${planningStyles.summary}`} aria-label="Résumé du planning">
          <span className={styles.counter}>{allUpcoming.length} à venir</span>
          <span className={styles.counter}>{unscheduled.length} à planifier</span>
        </div>
        <section className={styles.panel} aria-label="Calendrier des interventions">
          <div className={styles.viewTabs} aria-label="Vues du planning">
            {([ ["list", "Prioritaire"], ["week", "Semaine"], ["month", "Mois"] ] as const).map(([view, label]) =>
              <TabButton key={view} className={styles.viewTabButton} active={viewMode === view} aria-pressed={viewMode === view} onClick={() => setViewMode(view)}>{label}</TabButton>)}
          </div>

          {viewMode !== "list" ? <>
            <div className={planningStyles.toolbar} aria-label="Navigation du planning">
              <div className={styles.formActions}>
                <Button variant="outline" aria-label={viewMode === "month" ? "Mois précédent" : "Semaine précédente"} onClick={() => setSelectedDate((date) => movePlanningDate(date, viewMode, -1))}>Précédent</Button>
                <Button variant="outline" onClick={() => setSelectedDate(new Date())}>Aujourd’hui</Button>
                <Button variant="outline" aria-label={viewMode === "month" ? "Mois suivant" : "Semaine suivante"} onClick={() => setSelectedDate((date) => movePlanningDate(date, viewMode, 1))}>Suivant</Button>
              </div>
              <Input id="planning-date" label="Date du planning" type="date" value={selectedKey} onChange={(event) => { const date = parsePlanningDate(event.target.value); if (date) setSelectedDate(date); }} />
            </div>
            <h2 className={planningStyles.period} aria-live="polite" id="planning-period">{period}</h2>
          </> : <h2>Prochaines interventions</h2>}

          {viewMode === "list" ? <>
            {upcoming.length === 0 ? <p className={styles.emptyState} role="status">Aucune intervention à venir.</p> : <div className={styles.cardList}>{upcoming.map((item) => <InterventionCard key={item.id} item={item} />)}</div>}
            {unscheduled.length > 0 ? <section aria-label="Interventions à planifier"><h2>À planifier</h2><div className={styles.cardList}>{unscheduled.map((item) => <InterventionCard key={item.id} item={item} />)}</div></section> : null}
          </> : null}

          {viewMode === "week" ? <div className={`${styles.weekBoard} ${planningStyles.weekBoard}`} aria-labelledby="planning-period">
            {weekBuckets.map(({ date, events }, index) => <article className={styles.weekColumn} key={getPlanningDateKey(date)}>
              <button type="button" className={planningStyles.dayButton} aria-pressed={selectedKey === getPlanningDateKey(date)} aria-current={todayKey === getPlanningDateKey(date) ? "date" : undefined} aria-label={dateLabel(date)} onClick={() => setSelectedDate(date)}>
                {WEEK_DAYS[index]} {date.getDate()}<span>{formatInterventionCount(events.length)}</span>
              </button>
              {events.length === 0 ? <p className={styles.weekEmpty}>Aucune intervention</p> : events.map((item) => <InterventionCard key={item.id} item={item} />)}
            </article>)}
          </div> : null}

          {viewMode === "month" ? <>
            <div className={`${styles.calendarGrid} ${planningStyles.monthGrid}`} aria-labelledby="planning-period">
              {WEEK_DAYS.map((day) => <div key={day} className={styles.calendarHeader}>{day}</div>)}
              {monthCells.map(({ date, events }) => <article key={getPlanningDateKey(date)} className={`${styles.calendarCell} ${planningStyles.monthCell} ${date.getMonth() !== selectedDate.getMonth() ? planningStyles.outsideMonth : ""}`}>
                <button type="button" className={planningStyles.dayButton} aria-label={`${dateLabel(date)}, ${formatInterventionCount(events.length)}`} aria-pressed={selectedKey === getPlanningDateKey(date)} aria-current={todayKey === getPlanningDateKey(date) ? "date" : undefined} onClick={() => setSelectedDate(date)}>
                  {date.getDate()}<span className={planningStyles.dayCount}>{events.length > 0 ? events.length : <span className={planningStyles.srOnly}>Aucune intervention</span>}</span>
                </button>
                {events.slice(0, 2).map((item) => <Link key={item.id} href={getProviderInterventionHref(item.id)} className={`${styles.calendarEvent} ${planningStyles.monthEvent}`}>{item.title}</Link>)}
                {events.length > 2 ? <button type="button" className={planningStyles.moreButton} aria-label={`Voir les ${events.length} interventions du ${dateLabel(date)}`} onClick={() => setSelectedDate(date)}>+{events.length - 2}</button> : null}
              </article>)}
            </div>
            <section className={planningStyles.selectedDay} aria-label="Interventions du jour sélectionné" aria-live="polite">
              <h2>{dateLabel(selectedDate)}</h2>
              {selectedEvents.length === 0 ? <p className={styles.emptyState}>Aucune intervention pour cette date.</p> : <div className={styles.cardList}>{selectedEvents.map((item) => <InterventionCard key={item.id} item={item} />)}</div>}
            </section>
          </> : null}
        </section>
      </> : null}
    </div>
  </DashboardSectionShell></div>;
}
