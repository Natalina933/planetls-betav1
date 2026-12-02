import { NextRequest, NextResponse } from "next/server";
import { hasAssignmentReference } from "@/app/api/_shared/providerAssignmentInput";
import { attachProviderInterventionReports } from "@/app/api/_shared/providerInterventionReports";
import { asLooseSupabaseClient } from "@/app/api/_shared/untypedSupabase";
import { checkProviderReference, providerDb } from "../shared";
import { requireCurrentProviderAccess as requireProviderAuth } from "@/app/api/_shared/currentProviderAccess";
import type { ProviderInsert, ProviderRow } from "@/types/supabase-provider";

type ProviderInterventionRow = ProviderRow<"provider_interventions">;
const providerDbAny = asLooseSupabaseClient(providerDb);

export async function GET(req: NextRequest) {
  const authResult = await requireProviderAuth(req);
  if (!authResult.ok) return authResult.response;

  const { auth } = authResult;
  const providerProfileId = auth.userId;
  if (!providerProfileId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { data, error } = await providerDb
    .from("provider_interventions")
    .select("*")
    .eq("provider_profile_id", providerProfileId)
    .order("created_at", { ascending: false });

  if (error) {
    if (error.code === "42P01") {
      return NextResponse.json({
        items: [],
        summary: { total: 0, in_progress: 0, pending: 0, completed: 0 },
        interventions_schema_ready: false,
        note:
          "La table provider_interventions n'est pas encore appliquee en base. Lancez les migrations provider.",
      });
    }
    return NextResponse.json({ error: "Database error" }, { status: 500 });
  }

  const rows = (data ?? []) as ProviderInterventionRow[];
  const reports = await attachProviderInterventionReports(providerDbAny, rows);
  return NextResponse.json({
    items: reports.items,
    summary: {
      total: rows.length,
      in_progress: rows.filter((item) => item.status === "in_progress").length,
      pending: rows.filter((item) => item.status === "pending").length,
      completed: rows.filter((item) => item.status === "completed").length,
    },
    completion_reports_schema_ready: reports.schemaReady,
    note: rows.length === 0 ? "Aucune intervention artisan pour le moment." : null,
  });
}

export async function POST(req: NextRequest) {
  const authResult = await requireProviderAuth(req);
  if (!authResult.ok) return authResult.response;

  const { auth } = authResult;
  const providerProfileId = auth.userId;
  if (!providerProfileId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await req.json();
  if (hasAssignmentReference(body?.metadata)) {
    return NextResponse.json({ error: "Les références d’affectation sont réservées au serveur." }, { status: 400 });
  }
  const title = String(body?.title ?? "").trim();

  if (!title) {
    return NextResponse.json({ error: "title requis" }, { status: 400 });
  }

  if (body?.owner_profile_id != null || body?.reservation_id != null) {
    return NextResponse.json({ error: "Utilisez le parcours d’affectation pour associer un propriétaire ou un séjour." }, { status: 400 });
  }
  const clientId = typeof body?.client_id === "string" ? body.client_id : null;
  const deniedReference = await checkProviderReference("provider_clients", clientId, providerProfileId);
  if (deniedReference) return deniedReference;

  const insertPayload: ProviderInsert<"provider_interventions"> = {
    provider_profile_id: providerProfileId,
    client_id: clientId,
    title,
    description: typeof body?.description === "string" ? body.description : null,
    service_label: typeof body?.service_label === "string" ? body.service_label : null,
    status: typeof body?.status === "string" ? body.status : "pending",
    priority: typeof body?.priority === "string" ? body.priority : "normal",
    scheduled_start: typeof body?.scheduled_start === "string" ? body.scheduled_start : null,
    scheduled_end: typeof body?.scheduled_end === "string" ? body.scheduled_end : null,
    budget_amount: typeof body?.budget_amount === "number" ? body.budget_amount : null,
    currency: typeof body?.currency === "string" ? body.currency : "EUR",
    location_label: typeof body?.location_label === "string" ? body.location_label : null,
    metadata:
      body?.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata)
        ? body.metadata
        : {},
  };

  const { data, error } = await providerDb
    .from("provider_interventions")
    .insert(insertPayload)
    .select("*")
    .single();

  if (error) {
    if (error.code === "42P01") {
      return NextResponse.json(
        { error: "Table provider_interventions introuvable. Appliquez la migration provider." },
        { status: 500 },
      );
    }
    return NextResponse.json({ error: "Erreur creation intervention" }, { status: 500 });
  }

  return NextResponse.json(data, { status: 201 });
}
