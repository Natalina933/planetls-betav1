import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { loadPromptLibrary } from "@/server/prompt-library";
import { parseMasterPlan } from "./masterPlan";
import type { DailyPilotData } from "./DailyPilot";
import type { DeveloperLogCommit } from "./developerLog";

const execFileAsync = promisify(execFile);

/** Local, read-only observations. Never fetches, writes or reads private env files. */
export async function loadDailyPilotData(): Promise<DailyPilotData> {
  const observedAt = new Date().toISOString();
  const file = path.join(process.cwd(), "docs/master-plan-planetls.md");
  const git = (args: string[]) => execFileAsync("git", args, { cwd: process.cwd(), timeout: 3000, maxBuffer: 32_000, windowsHide: true }).then(result => result.stdout.trim()).catch(() => null);
  const [markdown, stats, branch, log, sync, prompts] = await Promise.all([
    fs.readFile(file, "utf8").catch(() => ""), fs.stat(file).catch(() => null),
    git(["branch", "--show-current"]),
    git(["log", "-5", "--pretty=format:%H|%h|%ad|%s", "--date=iso-strict"]),
    git(["rev-list", "--left-right", "--count", "HEAD...@{upstream}"]),
    loadPromptLibrary().then(payload => payload.prompts).catch(() => null),
  ]);
  const commits: DeveloperLogCommit[] = (log?.split("\n") ?? []).flatMap(line => {
    const [sha, shortSha, date, ...subject] = line.split("|");
    return /^[a-f0-9]{40}$/.test(sha) && date ? [{ sha, shortSha, date, subject: subject.join("|"), author: "Non collecté" }] : [];
  });
  const match = sync ? /^(\d+)\s+(\d+)$/.exec(sync) : null;
  return {
    plan: parseMasterPlan(markdown, stats?.mtime.toISOString() ?? observedAt), commits, prompts,
    reference: {
      observedAt, branch: branch || null, sha: commits[0]?.sha ?? null,
      synchronization: match ? { ahead: Number(match[1]), behind: Number(match[2]) } : null,
      environment: process.env.PLANETLS_DEV_MODE === "cloud" ? "cloud" : process.env.PLANETLS_DEV_MODE === "local" ? "local" : null,
    },
  };
}
