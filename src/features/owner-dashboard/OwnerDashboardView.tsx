"use client";

import { Fragment, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { toHousingPhotoUrl } from "@/app/lib/housingPhotoUrl";
import Link from "next/link";
import { ArrowUpRight, Search } from "lucide-react";
import { PublicIcon } from "@/components/ui/PublicIcon";
import { SERVICE_CATEGORY_ICON_PATHS as serviceIcons } from "@/app/lib/serviceCategoryIcon";
import { HOUSING_EQUIPMENT_LABELS } from "@/app/lib/housingEquipmentCatalog";
import type { useOwnerDashboardData } from "@/app/dashboard/owner/useOwnerDashboardData";
import { matchesHousingReference } from "@/app/lib/listingReferences";
import { readHousingAmenities } from "@/types/housing";
import { ownerDashboardContent as copy } from "./ownerDashboardContent";
import { Card, CardHeader, CardBody } from "@/components/ui/Card/Card";
import { Button } from "@/components/ui/Button/Button";
import { ButtonLink } from "@/components/ui/Button/ButtonLink";
import { Badge } from "@/components/ui/Badge/Badge";
import { Input } from "@/components/ui/Input/Input";
import { Select } from "@/components/ui/Select/Select";
import { Textarea } from "@/components/ui/Textarea/Textarea";
import { DashboardTimelineCard, type DashboardTimelineItem, type DashboardTimelineStatus } from "@/components/ui/dashboard/saas";
import { DashboardConfigurationCard, OWNER_CONFIGURATION_STEPS } from "@/features/shared/components";
import { OwnerNetworkSpotlight } from "./OwnerNetworkSpotlight";
import { getHousingStockSummary, normalizeHousingStockManagement } from "@/app/lib/housingStock";
import { type Management, type Widget, available } from "./ownerCockpit.types";
import { useOwnerCockpitPreferences, type CockpitControls } from "./useOwnerCockpitPreferences";
import { OwnerCockpitToolbar } from "./OwnerCockpitToolbar";
import { OwnerDeterministicCopilot } from "./OwnerDeterministicCopilot";
import { PropertyQuickDrawer } from "./PropertyQuickDrawer";
import { ActivePartners, InvoiceChart, useActivePartners } from "./CockpitInsights";
import styles from "./OwnerDashboardView.module.scss";

type Data = ReturnType<typeof useOwnerDashboardData>;
type Mission = Data["missions"][number];
const root = "/dashboard/owner";
const validDate = (value?: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value) : null;
const dateLabel = (value?: string | null) => validDate(value)?.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) ?? copy.unknownDate;
const isStay = (mission: Mission) => (mission.metadata?.mission_kind || mission.metadata?.kind) === "traveler_stay";
const isCanceled = (mission: Mission) => ["canceled", "cancelled", "rejected"].includes(mission.status ?? "");
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr");
const normalizeStatus = (value: unknown) => typeof value === "string" ? value.trim().toLowerCase() : "";
const isWithinNextDays = (value: string | null | undefined, start: Date, days: number) => {
  const date = validDate(value);
  if (!date) return false;
  const end = new Date(start);
  end.setDate(end.getDate() + days);
  return date >= start && date <= end;
};
const isSameLocalDay = (left: Date, right: Date) => left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth() && left.getDate() === right.getDate();
const shortDateLabel = (value: Date) => value.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const timeOnlyLabel = (value?: string | null) => validDate(value)?.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) ?? undefined;
const relativeDateLabel = (value: Date, today: Date) => {
  if (isSameLocalDay(value, today)) return "Aujourd'hui";
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (isSameLocalDay(value, tomorrow)) return "Demain";
  return "À venir";
};
const timelineStatus = (status?: string | null): DashboardTimelineStatus => {
  if (status === "completed") return "success";
  if (status === "in_progress" || status === "scheduled" || status === "date_confirmed") return "active";
  if (status === "cancelled" || status === "canceled" || status === "rejected") return "danger";
  if (status === "date_requested" || status === "date_proposed" || status === "to_schedule") return "warning";
  return "pending";
};
const isCleaningMission = (mission: Mission) => {
  const text = `${mission.title ?? ""} ${mission.description ?? ""}`.toLocaleLowerCase("fr");
  return text.includes("ménage") || text.includes("menage");
};
const isMissionToOrganize = (mission: Mission) => {
  if (isStay(mission) || isCanceled(mission) || normalizeStatus(mission.status) === "completed") return false;
  const status = normalizeStatus(mission.status);
  const workflowStatus = normalizeStatus(mission.workflow_status);
  const hasAssignee = Boolean(mission.concierge_name?.trim());
  return !hasAssignee || ["to_schedule", "date_requested", "date_proposed"].includes(status) || ["to_schedule", "date_requested", "date_proposed"].includes(workflowStatus);
};
const isOwnerDecisionQuote = (quote: Data["quotes"][number]) => ["sent", "pending"].includes(normalizeStatus(quote.status));
const requestHasPendingQuote = (request: Data["serviceRequests"][number]) => (
  normalizeStatus(request.quote_workflow_status) === "quote_pending" ||
  normalizeStatus(request.status) === "quoted" ||
  request.recipients?.some((recipient) => ["quoted", "sent"].includes(normalizeStatus(recipient.quote_status))) === true
);
const isOwnerActionRequest = (request: Data["serviceRequests"][number]) => {
  const status = normalizeStatus(request.status);
  const workflowStatus = normalizeStatus(request.request_workflow_status ?? request.workflow_status);
  if (["draft", "information_requested"].includes(status) || ["draft", "information_requested"].includes(workflowStatus)) return true;
  return requestHasPendingQuote(request);
};
const countLabel = (count: number, singular: string, plural: string) => `${count} ${count > 1 ? plural : singular}`;

function Section({ title, icon, href, label, children, id }: { title: string; icon?: string; href?: string; label?: string; children: ReactNode; id?: string }) {
  return <Card variant="large" className={styles.card} id={id}><CardHeader className={styles.sectionHeader}><h2>{icon && <PublicIcon src={icon} size={20} />} {title}</h2>{href && <ButtonLink variant={label === copy.addProperty ? "primary" : "ghost"} className={label === copy.addProperty ? styles.primary : styles.sectionLink} href={href}>{label ?? copy.all}<ArrowUpRight size={15} aria-hidden="true" /></ButtonLink>}</CardHeader><CardBody className={styles.sectionBody}>{children}</CardBody></Card>;
}

const subscribeHydration = () => () => {};
function Memo({ userId }: { userId: string }) {
  const ready = useSyncExternalStore(subscribeHydration, () => true, () => false);
  return ready ? <MemoEditor userId={userId} /> : null;
}

function MemoEditor({ userId }: { userId: string }) {
  const key = `planetls:owner-memo:v1:${userId}`;
  const [initial] = useState(() => {
    try { return { text: localStorage.getItem(key) ?? "", message: "" }; }
    catch { return { text: "", message: copy.memoError }; }
  });
  const [note, setNote] = useState(initial.text);
  const [message, setMessage] = useState(initial.message);
  return <Section title={copy.memo} icon="/icons/edit-svgrepo-com.svg"><label className={styles.srOnly} htmlFor="owner-memo">{copy.memo}</label><Textarea bare id="owner-memo" value={note} maxLength={5000} onChange={(event) => { setNote(event.target.value); setMessage(""); }} placeholder={copy.memoPlaceholder} /><p className={styles.muted}>{copy.memoHint}</p><Button className={styles.primary} onClick={() => { try { localStorage.setItem(key, note); setMessage(copy.memoSaved); } catch { setMessage(copy.memoError); } }}>{copy.save}</Button><p role="status">{message}</p></Section>;
}

function StayCalendar({ stays, properties }: { stays: Mission[]; properties: Data["properties"] }) {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [housing, setHousing] = useState("");
  const selected = stays.filter((stay) => !housing || matchesHousingReference({ propertyId: stay.property_id ?? null, metadata: stay.metadata ?? null }, housing));
  const offset = (month.getDay() + 6) % 7;
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  return <Section title={copy.calendar} icon="/icons/calendar-svgrepo-com.svg" href={`${root}/planning`} label={copy.calendarLink}>
    {properties.length > 1 && <label className={styles.selectLabel}>{copy.housingLabel}<Select bare aria-label={copy.housingLabel} value={housing} onChange={(event) => setHousing(event.target.value)}><option value="">{copy.allProperties}</option>{properties.map((property) => <option key={property.id} value={property.id}>{property.nom_logement ?? copy.unknownProperty}</option>)}</Select></label>}
    <div className={styles.month}><Button aria-label={copy.previousMonth} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><PublicIcon src="/icons/back-svgrepo-com.svg" size={18} /></Button><strong aria-live="polite">{month.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}</strong><Button aria-label={copy.nextMonth} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><PublicIcon src="/icons/more-svgrepo-com.svg" size={18} /></Button></div>
    <div className={styles.calendar}>{copy.weekdays.map((day, index) => <span key={index} className={styles.weekday}>{day}</span>)}{Array.from({ length: offset }, (_, index) => <span key={`blank-${index}`} />)}{Array.from({ length: count }, (_, index) => {
      const day = new Date(month.getFullYear(), month.getMonth(), index + 1);
      const end = new Date(month.getFullYear(), month.getMonth(), index + 2);
      const sameDay = (value: Date | null) => value?.toDateString() === day.toDateString();
      const arriving = selected.some((stay) => sameDay(validDate(stay.scheduled_start)));
      const departing = selected.some((stay) => sameDay(validDate(stay.scheduled_end)));
      const booked = selected.some((stay) => { const start = validDate(stay.scheduled_start); const finish = validDate(stay.scheduled_end); return start && finish && start < end && finish > day; });
      const label = [arriving && copy.arrival, departing && copy.departure, booked && copy.reserved].filter(Boolean).join(", ") || copy.noStay;
      return <span key={index} className={`${styles.day} ${booked ? styles.booked : ""} ${arriving ? styles.arriving : ""} ${departing ? styles.departing : ""}`} title={`${dateLabel(day.toISOString())} : ${label}`}><span>{index + 1}</span><span className={styles.srOnly}>{label}</span></span>;
    })}</div><div className={styles.legend}><span>● {copy.reserved}</span><span>↳ {copy.arrival}</span><span>↱ {copy.departure}</span></div><p className={styles.muted}>{copy.calendarHint}</p>
  </Section>;
}

type ConfigurationStatus = {
  completed: number;
  total: number;
  isComplete: boolean;
  onResume: () => void;
};

type ViewProps = {
  data: Data;
  userId: string;
  name: string;
  management?: Management;
  configurationStatus?: ConfigurationStatus;
  controls?: CockpitControls;
};

export function OwnerCockpit(props: ViewProps & { management: Management }) {
  const { data } = props;
  const archived = data.properties.filter(p => isArchived(p.statut));
  const properties = data.properties.filter(p => !isArchived(p.statut));
  const controls = useOwnerCockpitPreferences(props.userId, props.management, properties.map(p => String(p.id)));
  return <OwnerDashboardView {...props} controls={controls} data={{
    ...data, properties,
    missions: data.missions.filter(m => !archived.some(p => belongs(m, p.id))),
    serviceRequests: data.serviceRequests.filter(r => !archived.some(p => String(p.id) === String(r.property_housing_id))),
  }} />;
}

function stockReadings(raw: unknown) {
  const absent = "Non renseigné";
  const partial = "Données incomplètes";
  if (raw == null) return { stock: absent, linen: absent };
  if (typeof raw !== "object" || Array.isArray(raw)) return { stock: partial, linen: partial };
  const { consumables, laundry } = raw as Record<string, unknown>;
  const quantity = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0;
  const valid = Array.isArray(consumables) && consumables.every(c =>
    quantity(c?.currentQty ?? c?.current_qty) && quantity(c?.minQty ?? c?.min_qty));
  const l = laundry as Record<string, unknown> | undefined;
  const complete = l && [l.sheetSets ?? l.sheet_sets, l.duvetCovers ?? l.duvet_covers, l.pillowcases,
    l.towelSets ?? l.towel_sets, l.bathMats ?? l.bath_mats, l.blankets].every(quantity);
  const totals = getHousingStockSummary(normalizeHousingStockManagement(raw));
  return {
    stock: consumables == null ? absent : !valid ? partial : totals.consumableCount === 0 ? "0 consommable déclaré"
      : totals.lowConsumableCount + " au seuil ou en dessous sur " + totals.consumableCount,
    linen: laundry == null ? absent : complete ? totals.laundryTotal + " unités déclarées"
      : partial + (totals.laundryTotal > 0 ? " · " + totals.laundryTotal + " unités renseignées" : ""),
  };
}

const isArchived = (status: string | null) => ["archived", "deleted"].includes(normalizeStatus(status));
const belongs = (mission: Mission, id: number | string) =>
  matchesHousingReference({ propertyId: mission.property_id ?? null, metadata: mission.metadata ?? null }, id);
const isDraft = (status: string | null) => ["draft", "brouillon"].includes(normalizeStatus(status));
const statusLabel = (status: string | null) => isDraft(status) ? copy.draft :
  ["published", "active"].includes(status ?? "") ? copy.online :
  status === "archived" || status === "deleted" ? "Archivé" : status === "inactive" ? "Inactif" : "Statut à vérifier";
const safeAmenities = (infos: Data["properties"][number]["infos"]) =>
  readHousingAmenities(infos).filter(label => !/mot de passe|password|code|ssid|clé|pin\b|[:=]|wi[ -]?fi.+/i.test(label));
// Keep historical labels without inferring a more specific facility (e.g. private parking).
const equipmentLabels = new Set([...HOUSING_EQUIPMENT_LABELS, "Parking", "Ascenseur", "Cuisine", "Wifi", "Wi Fi"].map(normalize));
const equipmentIcons = new Map([
  ["climatisation", "/icons/air-conditioner-svgrepo-com.svg"],
  ["television", "/icons/television-svgrepo-com.svg"],
  ["micro-ondes", "/icons/micro-wave-oven-svgrepo-com.svg"],
  ["plaques de cuisson", "/icons/stove-svgrepo-com.svg"],
  ["hotte", "/icons/range-hood-svgrepo-com.svg"],
  ["refrigerateur", "/icons/refrigerator-svgrepo-com.svg"],
  ["lave-linge", serviceIcons.shirt],
  ["canape convertible", serviceIcons.comfort],
  ["canape-lit", serviceIcons.comfort],
]);

function renderAmenities(labels: string[]) {
  return labels.map((label, index) => {
    const src = equipmentIcons.get(normalize(label));
    return <Fragment key={label}>{index > 0 && " · "}{src && <PublicIcon src={src} size={16} />}{label}</Fragment>;
  });
}

export default function OwnerDashboardView({
  data: account, userId, configurationStatus, management = "unknown", controls,
}: ViewProps) {
  const router = useRouter();
  const partners = useActivePartners();
  const prefs = controls?.prefs;
  const housing = prefs?.housing ?? "";
  const expert = prefs?.mode === "expert";
  const [opened, setOpened] = useState<number | null>(null);
  const properties = account.properties.filter(p => !housing || String(p.id) === housing);
  const missions = account.missions.filter(m => !housing || belongs(m, housing));
  const data = { ...account, properties, missions,
    draftCount: properties.filter(p => isDraft(p.statut)).length,
    serviceRequests: account.serviceRequests.filter(r => !housing || String(r.property_housing_id) === housing),
  };
  const urgent = account.missions.filter(m => m.priority === "urgent" && !isCanceled(m) && normalizeStatus(m.status) !== "completed");
  const [query, setQuery] = useState("");
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const stays = data.missions.filter((mission) => isStay(mission) && !isCanceled(mission));
  const arrivals = stays.filter((stay) => stay.status !== "completed" && (validDate(stay.scheduled_start)?.getTime() ?? 0) >= today.getTime()).sort((a, b) => Date.parse(a.scheduled_start!) - Date.parse(b.scheduled_start!));
  const interventions = data.missions.filter((mission) => !isStay(mission) && !isCanceled(mission));
  const propertyName = (mission: Mission) => data.properties.find((property) => matchesHousingReference({ propertyId: mission.property_id ?? null, metadata: mission.metadata ?? null }, property.id))?.nom_logement ?? copy.unknownProperty;
  const pendingQuotes = data.quotes.filter(isOwnerDecisionQuote);
  const upcomingStays = arrivals.filter((stay) => isWithinNextDays(stay.scheduled_start, today, 7));
  const missionsToOrganize = data.missions.filter(isMissionToOrganize);
  const actionRequests = data.serviceRequests.filter(isOwnerActionRequest);
  const nextArrival = arrivals[0] ?? null;
  const nextArrivalNights = nextArrival ? (() => {
    const start = validDate(nextArrival.scheduled_start);
    const end = validDate(nextArrival.scheduled_end);
    return start && end ? Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000)) : null;
  })() : null;
  const actions = [
    { label: copy.finishProperty, count: data.draftCount, href: `${root}/logements` },
    { label: copy.checkQuotes, count: pendingQuotes.length, href: `${root}/devis` },
    { label: copy.checkInvoices, count: data.pendingInvoices.length, href: `${root}/factures` },
    { label: copy.answerMessages, count: data.unreadConversationCount, href: `${root}/messages` },
    { label: copy.followRequests, count: actionRequests.length, href: `${root}/demandes` },
  ].filter((action) => action.count > 0);
  const actionsRequiredCount = actions.reduce((total, action) => total + action.count, 0);
  const actionsRequiredHint = actionsRequiredCount > 0
    ? countLabel(actions.length, "catégorie à traiter", "catégories à traiter")
    : "Aucune action chargée";
  const documents = [...data.latestQuotes.map((quote) => ({ id: `quote-${quote.id}`, title: quote.quote_number || copy.estimate, type: copy.estimate, href: `${root}/devis` })), ...data.latestInvoices.map((invoice) => ({ id: `invoice-${invoice.id}`, title: invoice.invoice_number || copy.invoice, type: copy.invoice, href: `${root}/factures` }))];
  const searchItems = [...data.properties.map((property) => ({ id: `housing-${property.id}`, title: property.nom_logement || copy.unknownProperty, detail: property.ville || "", href: `${root}/logements/${property.id}` })), ...arrivals.map((stay) => ({ id: stay.id, title: stay.title || copy.upcoming, detail: propertyName(stay), href: `${root}/missions/${stay.id}` })), ...documents.map((document) => ({ ...document, detail: document.type }))];
  const results = query.trim() ? searchItems.filter((item) => normalize(`${item.title} ${item.detail}`).includes(normalize(query.trim()))) : [];
  const ownerKpis = [
    { label: "Séjours à venir", value: String(upcomingStays.length), hint: upcomingStays.length > 0 ? "7 prochains jours" : "Aucun séjour prévu", href: `${root}/planning` },
    { label: "Missions à organiser", value: String(missionsToOrganize.length), hint: missionsToOrganize.length > 0 ? "Sans intervenant" : "Aucune à organiser", href: `${root}/missions/overview`, tone: missionsToOrganize.length > 0 ? "attention" : "calm" },
    { label: "Actions requises", value: String(actionsRequiredCount), hint: actionsRequiredHint, href: "#owner-actions", tone: actionsRequiredCount > 0 ? "attention" : "calm" },
    { label: "Résultat du mois", value: "—", hint: "Données incomplètes", href: `${root}/finances/overview`, tone: "neutral" },
  ];
  const [flow, setFlow] = useState("Tout");
  const nextStepItems = data.missions.filter(m => flow === "Tout" || isStay(m) === (flow === "Séjours")).flatMap((mission): (DashboardTimelineItem & { sortDate: number })[] => {
    if (isCanceled(mission) || normalizeStatus(mission.status) === "completed") return [];
    const timelineProperty = data.properties.find((property) => matchesHousingReference({ propertyId: mission.property_id ?? null, metadata: mission.metadata ?? null }, property.id));
    const timelinePropertyName = timelineProperty?.nom_logement ?? "Logement";
    const timelineImageUrl = timelineProperty?.photo_principale ? toHousingPhotoUrl(timelineProperty.photo_principale, timelineProperty.id) : undefined;
    const statusLabel = copy.statuses[mission.status ?? ""] ?? undefined;
    const meta = mission.concierge_name ? `Intervenant : ${mission.concierge_name}` : undefined;
    const items: (DashboardTimelineItem & { sortDate: number })[] = [];
    const start = validDate(mission.scheduled_start);
    if (start && isWithinNextDays(mission.scheduled_start, today, 7)) {
      items.push({
        id: `${mission.id}-start`,
        status: isStay(mission) ? "active" : isCleaningMission(mission) ? "success" : timelineStatus(mission.status),
        statusLabel,
        dateLabel: relativeDateLabel(start, today),
        date: shortDateLabel(start),
        time: timeOnlyLabel(mission.scheduled_start),
        imageUrl: timelineImageUrl ?? (isStay(mission) ? "/icons/planetls-check-in.svg" : undefined),
        title: timelinePropertyName,
        description: isStay(mission) ? "Arrivée" : isCleaningMission(mission) ? "Ménage" : mission.title || "Intervention",
        meta: [isStay(mission) ? "Check-in" : null, timeOnlyLabel(mission.scheduled_start), meta].filter(Boolean).join(" · ") || undefined,
        sortDate: start.getTime(),
      });
    }
    const end = validDate(mission.scheduled_end);
    if (isStay(mission) && end && isWithinNextDays(mission.scheduled_end, today, 7)) {
      items.push({
        id: `${mission.id}-end`,
        status: "warning",
        statusLabel,
        dateLabel: relativeDateLabel(end, today),
        date: shortDateLabel(end),
        time: timeOnlyLabel(mission.scheduled_end),
        imageUrl: timelineImageUrl ?? "/icons/planetls-check-out.svg",
        title: timelinePropertyName,
        description: "Départ",
        meta: ["Check-out", timeOnlyLabel(mission.scheduled_end), meta].filter(Boolean).join(" · ") || undefined,
        sortDate: end.getTime(),
      });
    }
    return items;
  }).sort((a, b) => a.sortDate - b.sortDate).slice(0, 4).map(({ sortDate: _sortDate, ...item }) => item);
  const configurationTotal = configurationStatus?.total ?? OWNER_CONFIGURATION_STEPS.length;
  const configurationCompleted = Math.max(0, Math.min(configurationStatus?.completed ?? 0, configurationTotal));
  const configurationStatusToPass = configurationStatus
    ? {
        completed: configurationCompleted,
        total: configurationTotal,
        isComplete: configurationTotal > 0 && configurationCompleted === configurationTotal,
        onResume: configurationStatus.onResume,
      }
    : undefined;
  const operation = (id: number) => {
    const active = interventions.filter(m => belongs(m, id) && m.status !== "completed");
    const next = arrivals.find(m => belongs(m, id));
    return next ? "Arrivée · " + dateLabel(next.scheduled_start) : active.length
      ? countLabel(active.length, "intervention chargée", "interventions chargées") : "Aucune échéance chargée";
  };
  const current = properties.find(p => p.id === opened);
  function summarize(property: Data["properties"][number]) {
    const infos = property.infos;
    const raw = infos && "stock_management" in infos ? infos.stock_management : undefined;
    const next = arrivals.find(m => belongs(m, property.id));
    const pending = interventions.filter(m => belongs(m, property.id) && m.status !== "completed");
    return {
      id: property.id, name: property.nom_logement || copy.unknownProperty, city: property.ville || "Ville à préciser",
      status: statusLabel(property.statut), next: next ? dateLabel(next.scheduled_start) : "Aucune arrivée à venir parmi les séjours chargés",
      missions: pending.length ? countLabel(pending.length, "intervention non terminée", "interventions non terminées") : "Aucune intervention ouverte parmi les éléments chargés",
      equipment: renderAmenities(safeAmenities(infos).filter(label => equipmentLabels.has(normalize(label)))),
      ...stockReadings(raw),
      stayId: next?.id, interventionId: pending.length === 1 ? pending[0].id : undefined,
      photo: property.photo_principale ? toHousingPhotoUrl(property.photo_principale, property.id) : undefined,
      capacity: infos?.guest_capacity, rooms: infos?.bedroom_count, surface: infos?.surface_sqm,
      equipmentProvided: infos?.amenities != null || infos?.equipements != null,
    };
  }
  const blocks: Record<Widget, ReactNode> = {
    portfolio: (
    <Section title={copy.properties} icon="/icons/houses-svgrepo-com.svg" href={`${root}/logements/create`} label={copy.addProperty}><div className={styles.propertyGrid}>{data.properties.slice(0, expert ? undefined : 3).map((property) => {
        const summary = summarize(property);
        return <Card className={styles.property} key={property.id}><div className={styles.propertyImage}>{property.photo_principale ? <Image src={toHousingPhotoUrl(property.photo_principale, property.id)} unoptimized alt={property.nom_logement || copy.unknownProperty} fill sizes="(max-width: 700px) 100vw, 33vw" /> : null}<Badge className={styles.badge} data-tone={["active", "published"].includes(property.statut ?? "") ? "success" : "warning"}>{["active", "published"].includes(property.statut ?? "") ? copy.online : statusLabel(property.statut)}</Badge>
          <div className={styles.identity}><h3>{summary.name}</h3><p>{summary.city}</p></div>
        </div><div className={styles.propertyBody}><p className={styles.muted}>{[property.infos?.property_type, typeof property.infos?.guest_capacity === "number" ? copy.guests(property.infos.guest_capacity) : null].filter(Boolean).join(" · ")}</p><p className={styles.muted}>{[typeof property.infos?.bedroom_count === "number" ? copy.bedrooms(property.infos.bedroom_count) : null, typeof property.infos?.bathroom_count === "number" ? copy.bathrooms(property.infos.bathroom_count) : null, typeof property.infos?.surface_sqm === "number" ? copy.area(property.infos.surface_sqm) : null].filter(Boolean).join(" · ")}</p><p className={styles.muted}>{renderAmenities(safeAmenities(property.infos).slice(0, 3))}</p><p className={styles.muted}>{operation(property.id)}</p><div className={styles.readings}><span><b><PublicIcon src={serviceIcons.shopping} size={14} /> Stocks</b>{summary.stock}</span><span><b><PublicIcon src={serviceIcons.shirt} size={14} /> Linge</b>{summary.linen}</span><span><b><PublicIcon src="/icons/learn-svgrepo-com.svg" size={14} /> Welcome</b>Indisponible</span></div>
        <div className={styles.propertyActions}><Button variant="outline" size="compact" onClick={() => setOpened(property.id)}><PublicIcon src={serviceIcons.home} size={16} />Aperçu rapide</Button><Link href={`${root}/logements/${property.id}`}>{copy.details}<ArrowUpRight size={15} /></Link></div></div></Card>;
      })}</div>{!data.properties.length && <div className={styles.empty}><PublicIcon src={serviceIcons.home} size={35} /><p>{copy.noProperties}</p></div>}<ButtonLink variant="ghost" className={styles.sectionLink} href={`${root}/logements`}>{copy.allPropertiesLink}<ArrowUpRight size={15} aria-hidden="true" /></ButtonLink></Section>
    ),
    calendar: (
    <div className={styles.twoColumns}><StayCalendar key={housing} stays={stays} properties={data.properties} /><ActivePartners partners={partners ? partners.filter(row => properties.some(p => String(p.id) === String(row.housing.id))) : partners} /></div>
    ),
    exchanges: (
    <div className={styles.twoColumns}><Section title={copy.recentInterventions} icon={serviceIcons.hammer} href={`${root}/missions`} label={copy.allInterventions}>{interventions.length ? [...interventions].sort((a, b) => (validDate(b.updated_at || b.scheduled_start)?.getTime() ?? 0) - (validDate(a.updated_at || a.scheduled_start)?.getTime() ?? 0)).slice(0, 3).map((mission) => <Link className={styles.row} key={mission.id} href={`${root}/missions/${mission.id}`}><span className={styles.icon}><PublicIcon src={serviceIcons.wrench} size={18} /></span><div><strong>{mission.title || copy.recentInterventions}</strong><span>{propertyName(mission)}</span><small>{dateLabel(mission.scheduled_start)}</small></div><Badge className={styles.badge} data-tone={mission.status === "completed" ? "success" : mission.status === "in_progress" ? "info" : "warning"}>{copy.statuses[mission.status ?? ""] ?? copy.unknownDate}</Badge></Link>) : <p className={styles.empty}>{copy.noInterventions}</p>}</Section><Section title={housing ? "Messages du compte" : copy.messages} href={`${root}/messages`} label={copy.allMessages}>{data.conversations.length ? data.conversations.slice(0, 3).map((conversation) => <Link className={styles.row} key={conversation.id} href={`${root}/messages`}><span className={styles.icon}><PublicIcon src={serviceIcons.message} size={19} /></span><div><strong>{conversation.counterpart_name || conversation.subject || copy.messageFallback}</strong><span>{conversation.last_message_preview || copy.noPreview}</span><small>{dateLabel(conversation.last_message_at)}</small></div>{Boolean(conversation.unread_count) && <Badge className={styles.badge}>{conversation.unread_count}</Badge>}</Link>) : <p className={styles.empty}>{copy.noMessages}</p>}</Section></div>
    ),
    documents: (
      <div className={styles.twoColumns}><Section title={housing ? "Documents du compte" : copy.documents} href={`${root}/documents`} label={copy.allDocuments}>{documents.length ? documents.slice(0, 3).map((document) => <Link className={styles.row} href={document.href} key={document.id}><PublicIcon src={serviceIcons.file} size={22} aria-hidden="true" /><div><strong>{document.title}</strong><small>{document.type}</small></div><ArrowUpRight size={16} /></Link>) : <p className={styles.empty}>{copy.noDocuments}</p>}</Section>
        <Section title="Welcome" icon="/icons/learn-svgrepo-com.svg"><p className={styles.empty}>Statut du livret indisponible dans le cockpit.</p></Section>
      </div>
    ),
    network: (
    <div className={styles.dashboardHighlights}>
      <div className={styles.preferences}>
        {configurationStatusToPass ? (
          <DashboardConfigurationCard
            steps={OWNER_CONFIGURATION_STEPS.slice(0, configurationTotal).map((step) =>
              step.key === "housing" ? { ...step, label: "Fréquence d’aide" } : step
            )}
            configurationStatus={configurationStatusToPass}
            expanded
          />
        ) : null}
      </div>
      <OwnerNetworkSpotlight
        housing={data.properties.map((property) => ({
          name: property.nom_logement,
          city: property.ville,
        }))}
      />
    </div>
    ),
    finance: (
      <div className={styles.twoColumns}><InvoiceChart invoices={account.invoices} />
    <Section icon="/icons/gauge-svgrepo-com.svg" title={housing ? "Performances du compte" : copy.performance} href={`${root}/finances/overview`} label={copy.statistics}><div className={styles.performance}>{[copy.revenue, copy.occupancy, copy.rating, copy.forecast].map((label) => <div key={label}><span>{label}</span><strong>{label === copy.rating && data.averageRating !== null && data.averageRating !== undefined ? `${data.averageRating.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} / 5` : "—"}</strong><small>{label === copy.rating ? copy.recentData : copy.unavailable}</small></div>)}</div><p className={styles.muted}>{copy.performanceHint}</p></Section>
      </div>
    ),
    comparison: <div className={styles.twoColumns}>
      <Section title="Comparaison des logements" icon="/icons/houses-svgrepo-com.svg">
        {properties.length < 2 ? <p>Sélectionnez au moins deux logements via « Tous les logements » pour comparer.</p> :
          properties.map(p => <div key={p.id} className={styles.row}><strong>{p.nom_logement || copy.unknownProperty}</strong>
            <span>{p.infos?.guest_capacity != null ? copy.guests(p.infos.guest_capacity) : "Capacité inconnue"}</span>
            <span>{countLabel(upcomingStays.filter(m => belongs(m, p.id)).length, "arrivée chargée à 7 jours", "arrivées chargées à 7 jours")}</span>
          </div>)}
      </Section>
      <Section title="RSE"><p className={styles.empty}>Consommations d’eau et d’énergie indisponibles. Aucun bilan calculé.</p></Section>
    </div>,
    tools: (
    <div className={styles.bottomGrid}><div className={styles.tips}><PublicIcon src="/icons/favorite-svgrepo-com.svg" size={26} aria-hidden="true" /><h2>{copy.tips}</h2><p>{copy.tipsCopy}</p><details><summary>{copy.tipsButton}</summary><ul>{copy.tipsList.map((tip) => <li key={tip}>{tip}</li>)}</ul></details></div><Section title={copy.shortcutsTitle}><div className={styles.shortcuts}>{copy.shortcuts.map((shortcut) => <Link key={shortcut.label} href={shortcut.href}>{shortcut.label}<ArrowUpRight size={15} /></Link>)}</div></Section><Memo key={userId} userId={userId} /></div>
    ),
  };
  const order = prefs ? prefs.order.filter(id => available(prefs.mode).includes(id) && !prefs.hidden.includes(id)) : ["portfolio" as const];
  const icons = ["/icons/calendar-svgrepo-com.svg", serviceIcons.hammer, "/icons/completed-order-svgrepo-com.svg", "/icons/integral-svgrepo-com.svg"];
  return <div className={styles.dashboard} data-owner-dashboard="">
    {controls && <OwnerCockpitToolbar controls={controls} properties={account.properties}>
        <div className={styles.search}><Search size={20} aria-hidden="true" /><label className={styles.srOnly} htmlFor="owner-search">{copy.searchLabel}</label><Input bare id="owner-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={copy.search} aria-describedby="owner-search-scope" /></div>
    </OwnerCockpitToolbar>}
    <p id="owner-search-scope" className={styles.scope}>{housing ? "Logement et séjours sélectionnés, documents du compte." : copy.searchScope}</p>
        {query.trim() && <div className={styles.card} aria-live="polite">{results.length ? results.map((item) => <Link className={styles.row} href={item.href} key={item.id}><strong>{item.title}</strong><span>{item.detail}</span><ArrowUpRight size={16} /></Link>) : copy.noResults}</div>}
    <div className={styles.arrivalActions} role="group" aria-label="Actions rapides propriétaire">
      <ButtonLink className={styles.primary} href={`${root}/reservations`}><PublicIcon src="/icons/calendar-svgrepo-com.svg" />Ajouter une réservation</ButtonLink>
      <ButtonLink variant="secondary" href={`${root}/demandes`}><PublicIcon src={serviceIcons.hammer} />Créer une mission</ButtonLink>
    </div>
    <section className={styles.ownerKpis} aria-label="Indicateurs principaux propriétaire">
      {ownerKpis.map(({ label, value, hint, href, tone }, index) => {
        const content = <>
          <span className={styles.kpiIcon}><PublicIcon src={icons[index]} size="100%" /></span>
          <span className={styles.ownerKpiLabel}>{label}</span>
          <strong className={styles.ownerKpiValue}>{value}</strong>
          <span className={styles.ownerKpiHint}>{hint}</span>
        </>;
        return href ? (
          <Link key={label} className={styles.ownerKpiCell} href={href} data-tone={tone}>
            {content}
          </Link>
        ) : (
          <article key={label} className={styles.ownerKpiCell} data-tone={tone}>
            {content}
          </article>
        );
      })}
    </section>
    <p className={styles.scope}>Aperçu des éléments chargés · 24 missions maximum{housing && " · Devis, factures, messages, documents et urgences de tout le compte"}</p>
    {urgent.length > 0 && <section className={styles.urgent} aria-label="Urgences du compte">
      <h2><PublicIcon src="/icons/warning-triangle-svgrepo-com.svg" /> Urgences du compte</h2>
      {urgent.map(m => <Link key={m.id} href={`${root}/missions/${m.id}`}>⚠️ {m.title || "Mission urgente"} · {validDate(m.scheduled_start) ? dateLabel(m.scheduled_start) : "Date non planifiée"}</Link>)}
    </section>}
    {prefs && prefs.mode !== "simple" && <OwnerDeterministicCopilot
      key={JSON.stringify([housing, management, properties.map(p => [p.id, p.statut]), [...missionsToOrganize, ...upcomingStays].map(m => [m.id, m.status, m.scheduled_start, m.updated_at])])}
      management={management} drafts={data.draftCount} missions={missionsToOrganize.length} arrivals={upcomingStays.length} />}
    {nextArrival ? <Card className={`${styles.card} ${styles.nextArrival}`}>
      <CardHeader className={styles.sectionHeader}><h2><Image src="/icons/planetls-check-in.svg" width={30} height={30} alt="" /> {copy.nextArrival}</h2><Badge className={styles.badge}>{copy.inDays(Math.round((new Date(nextArrival.scheduled_start!).setHours(0, 0, 0, 0) - today.getTime()) / 86_400_000))}</Badge></CardHeader>
      <CardBody className={styles.nextArrivalBody}>
        <div className={styles.nextArrivalImage} aria-hidden="true"><PublicIcon src={serviceIcons.home} size={34} /></div>
        <div className={styles.nextArrivalDetails}>
          <div className={styles.nextArrivalTop}><span>{dateLabel(nextArrival.scheduled_start)}</span><strong>{validDate(nextArrival.scheduled_start)?.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) ?? copy.unknownDate}</strong></div>
          <h3>{nextArrival.title || copy.upcoming}</h3>
          <p className={styles.muted}>{propertyName(nextArrival)}</p>
          <ul className={styles.arrivalDetails}>{nextArrivalNights ? <li>{copy.nights(nextArrivalNights)}</li> : null}<li>{dateLabel(nextArrival.scheduled_start)} → {dateLabel(nextArrival.scheduled_end)}</li></ul>
          <div className={styles.arrivalActions}>
            <ButtonLink className={styles.primary} href={`${root}/missions/${nextArrival.id}`}>{copy.viewReservation}</ButtonLink>
            <ButtonLink variant="ghost" className={styles.sectionLink} href={`${root}/messages`}>{copy.contactTravelers}</ButtonLink>
          </div>
        </div>
      </CardBody>
    </Card> : null}
    <div className={styles.twoColumns}>
      <div className={styles.flow}>
        <div role="group" aria-label="Filtrer les prochaines étapes">
          <strong>Cadence · 7 jours</strong>
          {["Tout", "Séjours", "Missions"].map(label => <button key={label} aria-pressed={flow === label} onClick={() => setFlow(label)}>{label}</button>)}
        </div>
      {nextStepItems.length ? <DashboardTimelineCard title="Prochaines étapes" actionLabel="Voir le calendrier" onAction={() => router.push(`${root}/planning`)} items={nextStepItems} /> : <Section title="Prochaines étapes" href={`${root}/planning`} label="Voir le calendrier"><p className={styles.empty}>{flow === "Tout" ? "Aucun séjour ni aucune intervention planifiés dans les sept prochains jours parmi les éléments chargés." : "Aucune échéance chargée pour ce filtre."}</p></Section>}
      </div>
      <Section title={copy.actions} icon="/icons/completed-order-svgrepo-com.svg" id="owner-actions">{actions.length ? actions.map((action) => <Link className={styles.row} key={action.label} href={action.href}><PublicIcon src="/icons/check-1-svgrepo-com.svg" size={19} aria-hidden="true" /><strong>{action.label}</strong><Badge className={styles.badge}>{action.count}</Badge><PublicIcon src="/icons/more-svgrepo-com.svg" size={16} /></Link>) : <p className={styles.empty}>{copy.noActions}</p>}</Section>
    </div>
    {order.map(id => <div key={id} className={styles.block}>{blocks[id]}</div>)}
    {current && <PropertyQuickDrawer summary={summarize(current)}
      partners={partners ? partners.filter(p => String(p.housing.id) === String(current.id)).map(p => p.concierge.name) : partners} close={() => setOpened(null)} />}
    <blockquote className={styles.closing}>{copy.closing}</blockquote><footer className={styles.footer}><div><strong>{copy.brand}</strong><span>{copy.tagline}</span></div><Link href="/contact">{copy.help}</Link><Link href="/contact">{copy.contact}</Link></footer>
  </div>;
}
