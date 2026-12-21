import { NextRequest, NextResponse } from "next/server";
import {
  cleanString,
  getReservationMissionKey,
  profileDisplayName,
  reservationToTravelerStay,
  type ProfileMini,
  type PropertyMini,
  type ReservationRow,
} from "@/app/api/_shared/reservations";
import { asLooseSupabaseClient } from "@/app/api/_shared/untypedSupabase";
import { db } from "@/app/lib/dbServer";
import { buildTravelerStayDashboard, normalizeExplicitStayTime, normalizeTravelerStayStatus, type TravelerStayInput } from "@/app/lib/travelerStayCenter";
import {
  isRecord,
  mergeDuplicateTravelerStays,
  stringValue,
  workflowsAndMissionsToTravelerStays,
  type TravelerStayMissionRow,
  type TravelerStayReservationWorkflow,
} from "@/app/lib/travelerStaySupabase";
import { collectHousingReferenceIds, getHousingReferenceId } from "@/app/lib/listingReferences";
import { requireApiRole } from "@/server/auth/roleGuards";

const STAY_ROLES = new Set(["admin", "super_admin", "concierge", "concierge_pro"]);
const dbAny = asLooseSupabaseClient(db);

const reservationColumns = [
  "id", "owner_profile_id", "concierge_profile_id", "property_id", "channel", "traveler_first_name",
  "traveler_last_name", "guest_count", "adults_count", "children_count", "infants_count", "pets_count",
  "check_in_at", "check_out_at", "arrival_time_window", "departure_time_window", "status", "metadata", "created_at", "updated_at",
].join(",");
// Le titre et la description servent à reconnaître les anciennes missions sans liaison.
const missionColumns = "id,owner_profile_id,concierge_profile_id,title,description,status,priority,scheduled_start,scheduled_end,metadata,created_at,updated_at";
const linkedColumns = `reservation_id,${missionColumns}`;

function quantity(value: unknown) {
  if (typeof value === "string" && /^\d+$/.test(value.trim())) value = Number(value);
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function counts(row?: ReservationRow, metadata?: Record<string, unknown> | null) {
  // Une valeur canonique inconnue reste inconnue, même si une ancienne mission indique un sous-total.
  return {
    guest_count: quantity(row ? row.guest_count : metadata?.guest_count !== undefined ? metadata.guest_count : metadata?.guests),
    adults_count: quantity(row ? row.adults_count : metadata?.guest_adults),
    children_count: quantity(row ? row.children_count : metadata?.guest_children),
    infants_count: quantity(row ? row.infants_count : metadata?.guest_infants),
    pets_count: quantity(row ? row.pets_count : metadata?.guest_pets),
  };
}

function publicStay(stay: TravelerStayInput, totals: ReturnType<typeof counts>) {
  const override = Boolean(stay.preparationOverride && cleanString(stay.preparationOverrideReason));
  return {
    id: stay.id, reservationId: stay.reservationId, propertyLabel: stay.propertyLabel,
    ownerName: stay.ownerName, channel: stay.channel, status: normalizeTravelerStayStatus(stay.status), updatedAt: stay.updatedAt,
    primaryTraveler: {
      displayName: stay.primaryTraveler?.displayName ?? "Voyageur à renseigner",
      previousStays: quantity(stay.primaryTraveler?.previousStays),
    },
    guestCount: totals.guest_count, adultCount: totals.adults_count, childCount: totals.children_count,
    infantCount: totals.infants_count, petCount: totals.pets_count,
    checkIn: stay.checkIn, checkOut: stay.checkOut, messagesCount: quantity(stay.messagesCount),
    arrivalTimeWindow: normalizeExplicitStayTime(stay.arrivalTimeWindow),
    departureTimeWindow: normalizeExplicitStayTime(stay.departureTimeWindow),
    arrivalTimeConfirmed: Boolean(stay.arrivalTimeConfirmed || cleanString(stay.estimatedArrivalTime)),
    accessInstructionsReady: Boolean(stay.accessInstructionsReady || cleanString(stay.accessCode)),
    keysAvailable: stay.keysAvailable, cleaningDone: stay.cleaningDone, qualityChecked: stay.qualityChecked,
    linenReady: stay.linenReady, consumablesReady: stay.consumablesReady, equipmentChecked: stay.equipmentChecked,
    babyBedRequested: stay.babyBedRequested, babyBedConfirmed: stay.babyBedConfirmed,
    extraLinenRequested: stay.extraLinenRequested, extraLinenConfirmed: stay.extraLinenConfirmed,
    lateCheckoutRequested: stay.lateCheckoutRequested, lateCheckoutConfirmed: stay.lateCheckoutConfirmed,
    departureInstructionsReady: stay.departureInstructionsReady, checkoutInspectionDone: stay.checkoutInspectionDone,
    depositReviewed: stay.depositReviewed, preparationOverride: override,
    preparationOverrideReason: override ? "Dérogation enregistrée" : null,
    missions: stay.missions?.map(({ id, status, step, title }) => {
      // Le moteur reconnaît aussi les étapes par mots-clés dans les anciens titres.
      const keywords = ["cleaning", "menage", "control", "checkout", "check-out"];
      return {
        id, status,
        step: step && [...keywords, "controle", "checkin", "linen"].includes(step.toLowerCase()) ? step : null,
        title: keywords.filter(word => title.toLowerCase().includes(word)).join(" ") || "Mission du séjour",
      };
    }),
    incidents: stay.incidents?.map(({ id, status, priority }) => ({ id, status, priority, title: "Incident du séjour" })),
  };
}

function legacyCounts(missions: TravelerStayMissionRow[]) {
  const result = new Map<string, ReturnType<typeof counts>>();
  for (const mission of missions) {
    const key = getReservationMissionKey(mission) ?? mission.id;
    if (!result.has(key)) result.set(key, counts(undefined, mission.metadata));
  }
  return result;
}

function toMissionRow(value: Record<string, unknown>): TravelerStayMissionRow {
  return {
    id: String(value.id ?? ""),
    reservation_id: stringValue(value.reservation_id),
    title: stringValue(value.title),
    description: stringValue(value.description),
    status: stringValue(value.status),
    priority: stringValue(value.priority),
    scheduled_start: stringValue(value.scheduled_start),
    scheduled_end: stringValue(value.scheduled_end),
    metadata: isRecord(value.metadata) ? value.metadata : {},
    created_at: stringValue(value.created_at),
    updated_at: stringValue(value.updated_at),
  };
}

function isMissingMissionReservationIdColumn(error: { code?: string; message?: string; details?: string } | null) {
  const message = `${error?.message ?? ""} ${error?.details ?? ""}`.toLowerCase();
  return (
    (error?.code === "PGRST204" || error?.code === "42703" || message.includes("could not find") || message.includes("column")) &&
    message.includes("reservation_id")
  );
}

function groupReservationWorkflows(missions: TravelerStayMissionRow[]): TravelerStayReservationWorkflow[] {
  const workflows = new Map<string, TravelerStayReservationWorkflow>();
  for (const mission of missions) {
    const metadata = isRecord(mission.metadata) ? mission.metadata : {};
    const reservationId = mission.reservation_id ?? stringValue(metadata.reservation_id) ?? stringValue(metadata.reservation_workflow_id);
    if (!reservationId) continue;
    const current = workflows.get(reservationId) ?? {
      id: reservationId,
      reservation: {
        id: reservationId,
        property_label: metadata.property_label ?? null,
        guest_name: metadata.guest_name ?? null,
        check_in: metadata.check_in ?? null,
        check_out: metadata.check_out ?? null,
      },
      missions: [],
    };
    current.missions?.push(mission);
    workflows.set(reservationId, current);
  }
  return Array.from(workflows.values());
}

function metadataPatchForAction(body: Record<string, unknown>, actorProfileId: string) {
  const action = stringValue(body.action) ?? "";
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    traveler_stay_last_action: action,
    traveler_stay_last_action_at: now,
    traveler_stay_last_actor_profile_id: actorProfileId,
  };

  if (action === "confirm_arrival_time") {
    patch.arrival_time_confirmed = true;
    patch.estimated_arrival_time = stringValue(body.estimated_arrival_time) ?? stringValue(body.arrival_time) ?? now;
  } else if (action === "mark_access_ready") {
    patch.access_instructions_ready = true;
    if (stringValue(body.access_code)) patch.access_code = stringValue(body.access_code);
  } else if (action === "mark_linen_ready") {
    patch.linen_ready = true;
    patch.consumables_ready = true;
  } else if (action === "mark_equipment_checked") {
    patch.equipment_checked = true;
  } else if (action === "mark_departure_ready") {
    patch.departure_instructions_ready = true;
    patch.deposit_reviewed = true;
  } else if (action === "override_preparation") {
    const reason = stringValue(body.reason);
    if (!reason) {
      return { error: "Une raison est requise pour tracer l'override." };
    }
    patch.preparation_override = true;
    patch.preparation_override_reason = reason;
  } else {
    return { error: "Action séjour inconnue." };
  }

  return { patch, action };
}

async function loadStayMissions(stayId: string, userId: string, role: string) {
  const run = async (useReservationLink: boolean) => {
    let query = dbAny
      .from("missions")
      .select(useReservationLink ? linkedColumns : missionColumns)
      .order("scheduled_start", { ascending: true })
      .limit(80);

    query = useReservationLink
      ? query.or(`reservation_id.eq.${stayId},metadata->>reservation_workflow_id.eq.${stayId},metadata->>reservation_id.eq.${stayId},id.eq.${stayId}`)
      : query.or(`metadata->>reservation_workflow_id.eq.${stayId},metadata->>reservation_id.eq.${stayId},id.eq.${stayId}`);

    if (role !== "admin" && role !== "super_admin") {
      query = query.eq("concierge_profile_id", userId);
    }

    return query;
  };

  const firstAttempt = await run(true);
  if (isMissingMissionReservationIdColumn(firstAttempt.error)) {
    const fallback = await run(false);
    return { missions: ((fallback.data ?? []) as Record<string, unknown>[]).map(toMissionRow), error: fallback.error };
  }

  return { missions: ((firstAttempt.data ?? []) as Record<string, unknown>[]).map(toMissionRow), error: firstAttempt.error };
}

async function loadReservationStay(stayId: string, userId: string, role: string) {
  let query = dbAny.from("reservations").select("id,metadata").eq("id", stayId).limit(1);

  if (role !== "admin" && role !== "super_admin") {
    query = query.eq("concierge_profile_id", userId);
  }

  const { data, error } = await query.maybeSingle();
  return { reservation: (data ?? null) as ReservationRow | null, error };
}

export async function GET(req: NextRequest) {
  try {
    const guard = await requireApiRole(req, STAY_ROLES);
    if (!guard.ok) return guard.response;
    const { userId, role } = guard.auth;
    const url = new URL(req.url);
    const limitParam = Number(url.searchParams.get("limit") ?? "160");
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 240) : 160;

    const loadMissionList = async (includeReservationId: boolean) => {
      let missionQuery = dbAny
        .from("missions")
        .select(includeReservationId ? linkedColumns : missionColumns)
        .order("scheduled_start", { ascending: true })
        .limit(limit);

      if (role !== "admin" && role !== "super_admin") {
        missionQuery = missionQuery.eq("concierge_profile_id", userId);
      }

      return missionQuery;
    };
    let reservationQuery = dbAny
      .from("reservations")
      .select(reservationColumns)
      .order("check_in_at", { ascending: true })
      .limit(limit);

    if (role !== "admin" && role !== "super_admin") {
      reservationQuery = reservationQuery.eq("concierge_profile_id", userId);
    }

    const [{ data: missionData, error: missionError }, { data: reservationData, error: reservationError }] = await Promise.all([
      (async () => {
        const firstAttempt = await loadMissionList(true);
        if (isMissingMissionReservationIdColumn(firstAttempt.error)) return loadMissionList(false);
        return firstAttempt;
      })(),
      reservationQuery,
    ]);
    if (missionError || reservationError) {
      console.error("[GET /api/concierge/stays] DB error:", missionError ?? reservationError);
      return NextResponse.json({ error: "Erreur chargement séjours" }, { status: 500 });
    }

    const reservations = (reservationData ?? []) as ReservationRow[];
    const byId = new Map(reservations.map(row => [row.id, row]));
    const missions = ((missionData ?? []) as Record<string, unknown>[]).flatMap(raw => {
      const mission = toMissionRow(raw);
      const parent = byId.get(getReservationMissionKey(mission) ?? mission.id);
      if (parent && (raw.concierge_profile_id !== parent.concierge_profile_id ||
          raw.owner_profile_id !== parent.owner_profile_id)) return [];
      return [mission];
    });
    const legacy = missions.filter(mission => !byId.has(getReservationMissionKey(mission) ?? mission.id));
    const workflows = groupReservationWorkflows(legacy);
    const missionsByReservationId = new Map<string, TravelerStayMissionRow[]>();

    for (const mission of missions) {
      const reservationId = getReservationMissionKey(mission);
      if (!reservationId) continue;
      missionsByReservationId.set(reservationId, [...(missionsByReservationId.get(reservationId) ?? []), mission]);
    }

    const profileIds = Array.from(new Set(reservations.map((item) => item.owner_profile_id).filter(Boolean)));
    const propertyIds = Array.from(new Set(reservations.map((item) => item.property_id).filter(Boolean)));
    const housingIds = collectHousingReferenceIds(
      reservations.map((reservation) => ({ propertyId: reservation.property_id ?? null, metadata: reservation.metadata ?? null })),
    );
    const numericHousingIds = housingIds.filter((id) => /^\d+$/.test(id)).map((id) => Number(id));

    const [{ data: profiles }, { data: properties }, { data: housings }, { data: links }] = await Promise.all([
      profileIds.length
        ? dbAny.from("profiles").select("id,first_name,last_name,company_name").in("id", profileIds)
        : Promise.resolve({ data: [] }),
      propertyIds.length
        ? dbAny.from("properties").select("id,name,city,owner_id").in("id", propertyIds)
        : Promise.resolve({ data: [] }),
      numericHousingIds.length
        ? dbAny.from("housing").select("id,nom_logement,ville").in("id", numericHousingIds)
        : Promise.resolve({ data: [] }),
      numericHousingIds.length
        ? dbAny.from("housing_collaborations").select("housing_id,owner_profile_id,concierge_profile_id")
            .in("housing_id", numericHousingIds)
        : Promise.resolve({ data: [] }),
    ]);

    const profileMap = new Map<string, ProfileMini>();
    for (const { id, first_name, last_name, company_name } of (profiles ?? []) as ProfileMini[]) {
      profileMap.set(id, { id, first_name, last_name, company_name });
    }
    const propertyMap = new Map(((properties ?? []) as (PropertyMini & { owner_id: string })[])
      .map((item) => [item.id, item]));
    const allowedHousing = new Set(((links ?? []) as {
      housing_id: number; owner_profile_id: string; concierge_profile_id: string;
    }[]).map((link) => `${link.housing_id}:${link.owner_profile_id}:${link.concierge_profile_id}`));
    const housingNameById = new Map(
      (((housings ?? []) as Array<{ id: number; nom_logement?: string | null; ville?: string | null }>)).map((item) => [
        String(item.id),
        cleanString(item.nom_logement) ?? (item.ville ? `Logement à ${item.ville}` : "Logement"),
      ]),
    );

    const reservationStays = reservations.map((reservation) => {
      const property = propertyMap.get(reservation.property_id ?? "");
      const owned = property?.owner_id === reservation.owner_profile_id ? property : undefined;
      const housingId = getHousingReferenceId({ propertyId: reservation.property_id, metadata: reservation.metadata });
      const linked = housingId && allowedHousing.has(
        `${housingId}:${reservation.owner_profile_id}:${reservation.concierge_profile_id}`,
      );
      return reservationToTravelerStay({
        reservation,
        ownerName: profileDisplayName(profileMap.get(reservation.owner_profile_id), "Propriétaire"),
        propertyLabel: (linked ? housingNameById.get(housingId) : null)
          ?? cleanString(owned?.name) ?? (owned?.city ? `Logement à ${owned.city}` : null),
        missions: missionsByReservationId.get(reservation.id) ?? [],
      });
    });

    const historical = legacyCounts(legacy);
    const stays = mergeDuplicateTravelerStays([
      ...reservationStays,
      ...workflowsAndMissionsToTravelerStays({ workflows, missions: legacy }),
    ]).map(stay => publicStay(stay, historical.get(stay.id) ?? counts(byId.get(stay.id))));

    return NextResponse.json({
      stays,
      dashboard: buildTravelerStayDashboard(stays),
    });
  } catch (error) {
    console.error("[GET /api/concierge/stays] ERROR:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const guard = await requireApiRole(req, STAY_ROLES);
    if (!guard.ok) return guard.response;
    const { userId, role } = guard.auth;
    const body = (await req.json()) as Record<string, unknown>;
    const stayId = stringValue(body.stay_id) ?? stringValue(body.id);
    if (!stayId) {
      return NextResponse.json({ error: "stay_id requis" }, { status: 400 });
    }

    const actionPatch = metadataPatchForAction(body, userId);
    if ("error" in actionPatch) {
      return NextResponse.json({ error: actionPatch.error }, { status: 400 });
    }

    const { reservation, error: reservationError } = await loadReservationStay(stayId, userId, role);
    if (reservationError) {
      console.error("[PATCH /api/concierge/stays] reservation load error:", reservationError);
      return NextResponse.json({ error: "Erreur chargement séjour" }, { status: 500 });
    }

    if (reservation) {
      const metadata = isRecord(reservation.metadata) ? reservation.metadata : {};
      const nextMetadata = { ...metadata, ...actionPatch.patch };
      const { data, error: updateError } = await dbAny
        .from("reservations")
        .update({ metadata: nextMetadata })
        .eq("id", stayId)
        .select(reservationColumns)
        .single();

      if (updateError || !data) {
        console.error("[PATCH /api/concierge/stays] reservation update error:", updateError);
        return NextResponse.json({ error: "Erreur mise à jour séjour" }, { status: 500 });
      }

      return NextResponse.json({
        stay: publicStay(reservationToTravelerStay({ reservation: data as ReservationRow, missions: [] }), counts(data)),
        reservation: { id: data.id, status: data.status, ...counts(data) },
      });
    }

    const { missions, error } = await loadStayMissions(stayId, userId, role);
    if (error) {
      console.error("[PATCH /api/concierge/stays] load error:", error);
      return NextResponse.json({ error: "Erreur chargement séjour" }, { status: 500 });
    }
    if (missions.length === 0) {
      return NextResponse.json({ error: "Séjour introuvable" }, { status: 404 });
    }

    const updated: TravelerStayMissionRow[] = [];
    for (const mission of missions) {
      const metadata = isRecord(mission.metadata) ? mission.metadata : {};
      const nextMetadata = { ...metadata, ...actionPatch.patch };
      const { data, error: updateError } = await dbAny
        .from("missions")
        .update({ metadata: nextMetadata })
        .eq("id", mission.id)
        .select(missionColumns)
        .single<Record<string, unknown>>();

      if (updateError || !data) {
        console.error("[PATCH /api/concierge/stays] update error:", updateError);
        return NextResponse.json({ error: "Erreur mise à jour séjour" }, { status: 500 });
      }

      await dbAny.from("mission_events").insert({
        mission_id: mission.id,
        actor_profile_id: userId,
        event_type: `traveler_stay_${actionPatch.action}`,
        payload: {
          stay_id: stayId,
          reservation_id: mission.reservation_id ?? null,
          action: actionPatch.action,
          patch: actionPatch.patch,
        },
      });

      updated.push({ ...toMissionRow(data), reservation_id: mission.reservation_id });
    }

    const workflows = groupReservationWorkflows(updated);
    const stays = workflowsAndMissionsToTravelerStays({ workflows, missions: updated });
    const first = stays[0];
    return NextResponse.json({
      stay: first ? publicStay(first, legacyCounts(updated).get(first.id) ?? counts()) : null,
      updated_missions: updated.map(({ id, status }) => ({ id, status })),
    });
  } catch (error) {
    console.error("[PATCH /api/concierge/stays] ERROR:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
