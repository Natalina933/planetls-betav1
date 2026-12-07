import "server-only";

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parseMasterPlan } from "@/app/dashboard/admin/(product-tech)/developpement/masterPlan";

const git = promisify(execFile);
const options = { cwd: process.cwd(), timeout: 3000, maxBuffer: 8 * 1024 * 1024, windowsHide: true };

export async function loadDailyPilotageRegistry() {
  const { stdout } = await git("git", ["rev-parse", "HEAD"], options);
  const sha = stdout.trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("Révision du registre indisponible.");
  const { stdout: markdown } = await git("git", ["show", `${sha}:docs/master-plan-planetls.md`], options);
  return { sha, plan: parseMasterPlan(markdown, new Date().toISOString()) };
}
