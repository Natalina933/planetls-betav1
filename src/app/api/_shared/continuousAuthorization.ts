import { contractConditionsSchema } from "../../../features/housing-collaborations/contractConditions.ts";
import { collaborationLifecycle, lifecycleRecord, type CollaborationLifecycleRow } from "./collaborationLifecycle.ts";
import { agreedServiceSlugs, isContinuousCollaboration } from "./continuousCollaboration.ts";
import { getStayNeedForServiceSlug, normalizeStayNeed, SERVICE_CODES, STAY_NEED_SERVICE_SLUGS } from "./stayNeeds.ts";
import type { ReservationRow } from "./reservations";
import type { LooseSupabaseClient } from "./untypedSupabase";

type Link = CollaborationLifecycleRow & {
  id: string;
  housing_id: number | string;
  owner_profile_id: string;
  concierge_profile_id: string;
  quote_id?: string | null;
  service_request_id?: string | null;
};

export function requiresSignedContract(row: CollaborationLifecycleRow) {
  const scope = lifecycleRecord(row.scope);
  return scope.continuous_collaboration === true || scope.activation_basis === "signed_contract"
    || scope.activation_basis === "accepted_quote";
}

// Les lignes historiques actives ne constituent pas une preuve de signature.
export async function continuousAuthorization(db: LooseSupabaseClient, row: Link) {
  const scope = lifecycleRecord(row.scope);
  const slugs = scope.operational_service_slugs;
  const owner = row.owner_profile_id, concierge = row.concierge_profile_id;
  if (!collaborationLifecycle(row).canCreateInterventions || scope.continuous_collaboration !== true
    || !owner || !concierge || owner === concierge || !row.id || !row.housing_id
    || !row.quote_id || !row.service_request_id || !Array.isArray(slugs)) return null;

  const [contract, quote, request, housing] = await Promise.all([
    db.from("services_contracts").select("id").eq("collaboration_id", row.id).maybeSingle(),
    db.from("quotes").select("id,currency,status,owner_profile_id,concierge_profile_id,service_request_id").eq("id", row.quote_id).maybeSingle(),
    db.from("service_requests").select("property_id,owner_profile_id,metadata,requested_services").eq("id", row.service_request_id).maybeSingle(),
    db.from("housing").select("proprietaire").eq("id", row.housing_id).maybeSingle(),
  ]);
  const owners = ["owner_profile_id", "owner_id", "proprietaire_id", "id", "userId", "profile_id"]
    .map(key => housing.data?.proprietaire?.[key]).filter(id => id != null && id !== "");
  if (contract.error || quote.error || request.error || housing.error || !contract.data?.id
    || !owners.length || owners.some(id => id !== owner)
    || quote.data?.status !== "accepted" || quote.data.owner_profile_id !== owner
    || quote.data.concierge_profile_id !== concierge || quote.data.service_request_id !== row.service_request_id
    || request.data?.owner_profile_id !== owner || request.data.metadata?.selected_quote_id !== row.quote_id
    || !isContinuousCollaboration(request.data)) return null;

  const { data: version, error } = await db.from("services_contract_versions")
    .select("id,status,version_number,conditions,owner_accepted_by,concierge_accepted_by,owner_accepted_at,concierge_accepted_at")
    .eq("contract_id", contract.data.id).in("status", ["signed", "signing", "ready_to_sign"])
    .order("version_number", { ascending: false }).limit(1).maybeSingle();
  if (error || !version?.id || version.status !== "signed"
    || version.owner_accepted_by !== owner || version.concierge_accepted_by !== concierge
    || !version.owner_accepted_at || !version.concierge_accepted_at) return null;
  const conditions = contractConditionsSchema.safeParse(version.conditions);
  if (!conditions.success) return null;
  const { duration, services } = conditions.data;
  const { data: signatures, error: signatureError } = await db.from("contract_version_signatures")
    .select("signer_role,signer_profile_id").eq("contract_version_id", version.id);
  if (signatureError || !Array.isArray(signatures) || signatures.length !== 2
    || !signatures.some(s => s.signer_role === "owner" && s.signer_profile_id === owner)
    || !signatures.some(s => s.signer_role === "concierge" && s.signer_profile_id === concierge)) return null;
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  if (duration.startsOn > today || (duration.endsOn && duration.endsOn < today)
    || (row.ends_on && row.ends_on < today) || !collaborationLifecycle(row, now).canCreateInterventions) return null;

  const agreed = agreedServiceSlugs(request.data);
  return {
    quote: quote.data,
    request: request.data,
    contractId: contract.data.id as string,
    allowsShare(actions: unknown) {
      if (!Array.isArray(actions)) return false;
      if (!actions.length) return Boolean(this.serviceState("admin_booking_management"));
      return actions.every(action => {
        const need = normalizeStayNeed(action);
        return need && this.serviceState(STAY_NEED_SERVICE_SLUGS[need]);
      });
    },
    coversPeriod(start: string, end: string) {
      const from = new Date(start), until = new Date(end);
      if (!(from < until)) return false;
      const lastDay = until.toISOString().slice(0, 10);
      return from.toISOString().slice(0, 10) >= duration.startsOn
        && (!duration.endsOn || lastDay <= duration.endsOn)
        && (!row.ends_on || lastDay <= row.ends_on)
        && collaborationLifecycle(row, until).canCreateInterventions;
    },
    serviceState(slug: string) {
      if (!slugs.includes(slug) || !agreed.includes(slug)) return null;
      const need = getStayNeedForServiceSlug(slug);
      const code = need ? SERVICE_CODES[need] : slug === "admin_booking_management" ? "RESERVATIONS" : null;
      const state = services.find(service => service.code === code)?.state;
      return state === "AUTOMATIQUE" || state === "SUR_DEMANDE" ? state : null;
    },
  };
}

/** Revalider le partage courant, sans transformer une réservation autonome en mandat. */
export async function currentReservationShare(db: LooseSupabaseClient, reservation: ReservationRow) {
  const metadata = lifecycleRecord(reservation.metadata);
  const storedId = metadata.collaboration_id;
  if (storedId != null && (typeof storedId !== "string" || !storedId.trim())) return false;
  let linkId = storedId;
  if (reservation.contract_id) {
    const contract = await db.from("services_contracts").select("collaboration_id")
      .eq("id", reservation.contract_id).maybeSingle();
    if (contract.error || !contract.data) return false;
    if (storedId && storedId !== contract.data.collaboration_id) return false;
    linkId = contract.data.collaboration_id;
  }
  if (!linkId) return true;
  const { data: link, error } = await db.from("housing_collaborations")
    .select("id,housing_id,owner_profile_id,concierge_profile_id,status,scope,ends_on,quote_id,service_request_id")
    .eq("id", linkId).maybeSingle();
  if (error || !link || link.owner_profile_id !== reservation.owner_profile_id
    || link.concierge_profile_id !== reservation.concierge_profile_id) return false;
  if (!requiresSignedContract(link)) return collaborationLifecycle(link).canCreateInterventions;

  const housingIds = [metadata.housing_id, metadata.property_housing_id].filter(id => id != null);
  if (!reservation.contract_id || !housingIds.length || housingIds.some(id => String(id) !== String(link.housing_id))) return false;
  const permission = await continuousAuthorization(db, link);
  return !!permission && permission.contractId === reservation.contract_id
    && (!reservation.property_id || reservation.property_id === permission.request.property_id)
    && permission.coversPeriod(reservation.check_in_at, reservation.check_out_at)
    && permission.allowsShare(metadata.requested_actions ?? []);
}
