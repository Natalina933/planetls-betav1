import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isDevWorkspaceAuthEnabled } from "@/server/auth/devWorkspace";

const workspaces = {
  owner: { key: "owner", label: "Propriétaire", href: "/dashboard/owner" },
  concierge: { key: "concierge", label: "Conciergerie", href: "/dashboard/concierge" },
  provider: { key: "provider", label: "Artisan", href: "/dashboard/provider" },
  admin: { key: "admin", label: "Administrateur", href: "/dashboard/admin" },
} as const;

function localSupabaseUrl(req: NextRequest) {
  // Both launchers set AUTH_URL from the actual loopback listening port.
  const port = /^http:\/\/127\.0\.0\.1:(\d+)$/.exec(process.env.AUTH_URL ?? "")?.[1];
  const headers = req.headers;
  const host = headers.get("host") ?? req.nextUrl.host;
  const loopbackHosts = [`localhost:${port}`, `127.0.0.1:${port}`];
  const forwardedFor = headers.get("x-forwarded-for");
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL ||
      process.env.PLANETLS_DEV_LAUNCHER !== "approved-loopback" ||
      !port || !loopbackHosts.includes(host) || !loopbackHosts.includes(req.nextUrl.host) ||
      req.nextUrl.protocol !== "http:" ||
      headers.has("forwarded") || headers.has("x-real-ip") ||
      (headers.get("x-forwarded-host") ?? host) !== host ||
      (headers.get("x-forwarded-port") ?? port) !== port ||
      (headers.get("x-forwarded-proto") ?? "http") !== "http" ||
      (forwardedFor !== null && !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(forwardedFor)) ||
      headers.get("sec-fetch-site") === "cross-site" ||
      (headers.get("origin") ?? `http://${host}`) !== `http://${host}`) return null;
  const configured = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!configured || configured !== process.env.PLANETLS_DEV_TARGET) return null;
  if (process.env.PLANETLS_DEV_MODE === "local" &&
      ["http://127.0.0.1:54321", "http://localhost:54321"].includes(configured.replace(/\/$/, ""))) return configured;
  if (process.env.PLANETLS_DEV_MODE === "cloud" && /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(configured)) return configured;
  return null;
}

function credentialPrefix(key: string) {
  return `PLS_${process.env.PLANETLS_DEV_MODE === "cloud" ? "STAGING" : "LOCAL"}_${key.toUpperCase()}`;
}

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(req: NextRequest) {
  if (!localSupabaseUrl(req)) return json({ error: "Introuvable" }, 404);
  const missing = Object.keys(workspaces).flatMap((key) => ["EMAIL", "PASSWORD"].map((field) => `${credentialPrefix(key)}_${field}`)).filter((key) => !process.env[key]);
  return json({ enabled: isDevWorkspaceAuthEnabled(), workspaces: Object.values(workspaces), diagnostic: !isDevWorkspaceAuthEnabled() ? "Activation requise : WORKSPACE_QUICK_LOGIN_ENABLED=true dans le fichier dédié, puis redémarrez le lanceur." : missing.length ? `Variables manquantes : ${missing.join(", ")}. Configurez le fichier dédié puis redémarrez le lanceur.` : "" });
}

export async function POST(req: NextRequest) {
  const url = localSupabaseUrl(req);
  if (!url) return json({ error: "Introuvable" }, 404);
  if (!isDevWorkspaceAuthEnabled()) return json({ error: "Activation requise : WORKSPACE_QUICK_LOGIN_ENABLED=true." }, 403);
  const body = await req.json().catch(() => null);
  const key = body?.workspace;
  if (typeof key !== "string" || !Object.hasOwn(workspaces, key)) {
    return json({ error: "Sélectionnez un espace valide." }, 400);
  }
  const workspace = workspaces[key as keyof typeof workspaces];
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return json({ error: "Configuration Supabase locale indisponible." }, 503);

  try {
    const supabase = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const prefix = credentialPrefix(workspace.key);
    const missing = ["EMAIL", "PASSWORD"].map((field) => `${prefix}_${field}`).filter((name) => !process.env[name]);
    if (missing.length) return json({ error: `Variables manquantes : ${missing.join(", ")}.` }, 503);
    const configuredEmail = process.env[`${prefix}_EMAIL`];
    const expectedEmail = configuredEmail!.toLowerCase();
    const { data, error } = await supabase.from("profiles")
      .select("email")
      .eq("role", workspace.key)
      .eq("status", "active")
      .eq("email", expectedEmail)
      .maybeSingle();

    if (error) return json({ error: "Impossible de lire le profil de recette." }, 503);
    if (!data?.email) return json({ error: "Compte de recette local introuvable." }, 404);
    // Only explicitly configured local test credentials; never reuse ADMIN_PASSWORD.
    const password = process.env[`${prefix}_PASSWORD`];
    return json({ workspace: workspace.key, email: data.email, href: workspace.href, label: workspace.label,
      ...(password ? { password } : {}),
    });
  } catch {
    return json({ error: "Impossible de lire le profil de recette." }, 503);
  }
}
