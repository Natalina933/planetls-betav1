import "server-only";
import { z } from "zod";
import type { DraftSuggestionProvider } from "./draftSuggestion";

const WINDOW_MS = 60_000;
const MAX_ACTIVE_PROFILES = 2000;

function boundedInteger(value: string | undefined, fallback: number, min: number, max: number) {
  const parsed = Number(value);
  return value && Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

export function getDraftPilot(env: Readonly<Record<string, string | undefined>> = process.env) {
  if (env.PLANETLS_AI_ENABLED !== "true" || env.VERCEL_ENV === "production") return null;
  return {
    provider: env.PLANETLS_AI_PROVIDER,
    model: env.PLANETLS_AI_MODEL?.trim(),
    key: env.OPENAI_API_KEY?.trim(),
    profiles: new Set(env.PLANETLS_AI_PILOT_PROFILES?.toLowerCase().split(",").map(id => id.trim()).filter(Boolean)),
    timeout: boundedInteger(env.PLANETLS_AI_TIMEOUT_MS, 8000, 1000, 15000),
    contextMessages: boundedInteger(env.PLANETLS_AI_CONTEXT_MESSAGES, 3, 0, 6),
    outputTokens: boundedInteger(env.PLANETLS_AI_MAX_OUTPUT_TOKENS, 400, 16, 1200),
    userLimit: boundedInteger(env.PLANETLS_AI_USER_PER_MINUTE, 4, 1, 30),
    tenantLimit: boundedInteger(env.PLANETLS_AI_TENANT_PER_MINUTE, 8, 1, 60),
  };
}

type Pilot = NonNullable<ReturnType<typeof getDraftPilot>>;
type Bucket = { expires: number; active: boolean; requests: Set<string>; lastStart: number };
const users = new Map<string, Bucket>();
const tenants = new Map<string, Bucket>();

export function acquireDraftSlot(pilot: Pilot, user: string, tenant: string, requestId: string, now = Date.now()) {
  function getBucket(buckets: Map<string, Bucket>, id: string) {
    const bucket = buckets.get(id);
    if (bucket && (bucket.active || bucket.expires > now)) return bucket;
    for (const [key, entry] of buckets) {
      if (!entry.active && entry.expires <= now) buckets.delete(key);
    }
    if (buckets.size >= MAX_ACTIVE_PROFILES) return null;
    const fresh = { expires: now + WINDOW_MS, active: false, requests: new Set<string>(), lastStart: -Infinity };
    buckets.set(id, fresh);
    return fresh;
  }

  const userBucket = getBucket(users, user);
  const tenantBucket = getBucket(tenants, tenant);
  if (!userBucket || !tenantBucket || userBucket.active || tenantBucket.active
    || userBucket.requests.has(requestId) || tenantBucket.requests.has(requestId)
    || now - userBucket.lastStart < 1000 || now - tenantBucket.lastStart < 1000
    || userBucket.requests.size >= pilot.userLimit || tenantBucket.requests.size >= pilot.tenantLimit) return null;

  for (const bucket of [userBucket, tenantBucket]) {
    bucket.active = true;
    bucket.requests.add(requestId);
    bucket.lastStart = now;
  }
  return () => { userBucket.active = false; tenantBucket.active = false; };
}

const responseSchema = z.object({
  status: z.literal("completed"),
  output: z.array(z.object({ type: z.string(), role: z.string().optional(), content: z.unknown().optional() })),
  usage: z.object({ input_tokens: z.number().int().nonnegative(), output_tokens: z.number().int().nonnegative() }).optional(),
});
const textParts = z.array(z.object({ type: z.literal("output_text"), text: z.string() })).min(1);

export function createDraftProvider(pilot: Pilot, transport = fetch): DraftSuggestionProvider | null {
  const { model, key, outputTokens } = pilot;
  if (pilot.provider !== "openai" || !model || !key) return null;

  return {
    async suggest(input, policy, signal) {
      const response = await transport("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        cache: "no-store",
        redirect: "error",
        signal,
        body: JSON.stringify({
          model, store: false, tools: [], max_output_tokens: outputTokens,
          instructions: policy.instructions.join("\n"),
          input: JSON.stringify(input),
        }),
      });
      if (!response.ok) throw new Error("Fournisseur indisponible");
      const result = responseSchema.parse(await response.json());
      const messages = result.output.filter(item => item.type !== "reasoning");
      if (messages.length !== 1 || messages[0].type !== "message" || messages[0].role !== "assistant") {
        throw new Error("Réponse fournisseur invalide");
      }
      const text = textParts.parse(messages[0].content).map(part => part.text).join("\n");
      if (result.usage) {
        console.info("[planetls-ai] draft usage", {
          provider: "openai", inputTokens: result.usage.input_tokens, outputTokens: result.usage.output_tokens,
        });
      }
      return { text, warnings: input.action === "reply" && !input.messages?.length ? ["context_unavailable"] : [] };
    },
  };
}
