import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

function parseEnv(output) {
  const values = {};

  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    values[match[1]] = match[2].trim().replace(/^['"]|['"]$/g, "");
  }

  return values;
}

export function assertLocalSupabaseUrl(value) {
  const url = new URL(value);
  if (url.origin !== "http://127.0.0.1:54321" || url.pathname !== "/" || url.search || url.hash || url.username || url.password) {
    throw new Error("Tests locaux : seule une API Supabase http://127.0.0.1:54321 est autorisée.");
  }
}

export function getLocalSupabaseEnv() {
  const cli = fileURLToPath(new URL(`../node_modules/supabase/bin/supabase${process.platform === "win32" ? ".exe" : ""}`, import.meta.url));
  let status;
  try {
    status = parseEnv(execFileSync(cli, ["status", "-o", "env"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    }));
  } catch {
    throw new Error("Statut Supabase local indisponible. Vérifiez Docker puis lancez npx supabase start.");
  }

  if (!status.API_URL || !status.ANON_KEY || !status.SERVICE_ROLE_KEY) {
    throw new Error("Supabase local n'est pas démarré. Lancez d'abord `npx supabase start`.");
  }

  assertLocalSupabaseUrl(status.API_URL);

  return {
    NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
    SUPABASE_URL: status.API_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
  };
}
