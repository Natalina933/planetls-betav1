import { NextRequest, NextResponse } from "next/server";
import { executeDailyPilotage } from "@/server/admin/dailyPilotage";
import { loadDailyPilotageRegistry } from "@/server/admin/dailyPilotageRegistry";
import { readAdminAppToken, readAdminMfaIdentity, requireAdminApiAccess } from "@/server/auth/adminAccess";
import { getAdminMfaPolicy } from "@/server/auth/adminMfaPolicy";
import { parisDay } from "@/app/dashboard/admin/(product-tech)/developpement/dailyPlanning";

export async function GET(request: NextRequest) {
  const result = await executeDailyPilotage({
    async authorize() {
      const access = await requireAdminApiAccess(request);
      if (!access.ok) return { status: access.status };
      if (["off", "unavailable"].includes(getAdminMfaPolicy())) return { status: 503 };
      const identity = readAdminMfaIdentity(await readAdminAppToken(request), access.auth.userId);
      return identity ? { identity } : { status: 403 };
    },
    // The proposal grants no EXECUTE to the application's database roles.
    // A qualified transport and workspace provisioning are required before wiring them here.
    workspaceId: undefined,
    registry: loadDailyPilotageRegistry,
  }, parisDay(new Date().toISOString()));
  return NextResponse.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
}
