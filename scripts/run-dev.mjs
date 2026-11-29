import fs from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { getLocalSupabaseEnv } from "./local-supabase-env.mjs";
import { buildDevEnvironment, cloudFile, localFile, readEnvFile, inheritedSupabaseOverrides } from "./dev-environment.mjs";

export function runDev(mode, args = process.argv.slice(2)) {
  let port = "3000";
  let e2e = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--port" || arg === "-p") port = args[++i];
    else if (arg === "--hostname" || arg === "-H") {
      if (!["127.0.0.1", "localhost"].includes(args[++i])) throw new Error("Écoute loopback obligatoire.");
    } else if (arg === "--e2e" && mode === "local") e2e = true;
    else if (!["--webpack", "--isolated"].includes(arg)) throw new Error("Option de démarrage inconnue ou ambiguë.");
  }
  const file = mode === "local" ? localFile : cloudFile;
  execFileSync("git", ["check-ignore", "--quiet", file], { stdio: "ignore", windowsHide: true });
  const selected = readEnvFile(file, mode === "local");
  const review = mode === "cloud" ? JSON.parse(fs.readFileSync("config/dev-cloud-target.json", "utf8")) : undefined;
  const env = buildDevEnvironment({ mode, port, inherited: process.env,
    config: mode === "local" ? getLocalSupabaseEnv() : selected,
    credentials: selected, review,
    sessionSecret: randomBytes(32).toString("hex"),
  });
  const overrides = inheritedSupabaseOverrides(process.env, env);
  if (overrides.length) {
    console.warn(`Variables Supabase héritées ignorées au profit de la configuration ${mode.toUpperCase()} validée : ${overrides.join(", ")}.`);
  }
  if (e2e) env.LOCAL_E2E_MODE = "true";
  if (args.includes("--isolated")) env.NEXT_DIST_DIR += `-${port}`;
  console.log(`PlanetLS — mode ${mode.toUpperCase()} — serveur http://127.0.0.1:${port} — configuration cohérente.`);
  const child = spawn(process.execPath, [fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url)), "dev", "--webpack", "--hostname", "127.0.0.1", "--port", port], {
    stdio: "inherit", windowsHide: true, env,
  });
  child.on("error", () => { console.error("Démarrage Next.js impossible."); process.exitCode = 1; });
  child.on("exit", (code) => { process.exitCode = code ?? 1; });
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
  return child;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { runDev("cloud"); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
