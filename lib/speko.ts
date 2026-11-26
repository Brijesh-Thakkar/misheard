// Thin Speko client. Shapes verified against docs + real calls in M0 (docs/speko-notes.md).
import { randomUUID } from "node:crypto";
import { env } from "./env";

export type Routing =
  | { mode: "explicit"; provider: string; model: string }
  | { mode: "auto"; objective?: "balanced" | "quality" | "latency" | "cost" };

export type Route = { provider: string; model: string; region?: string; attempt_id?: string };

export type TranscribeOk = { ok: true; text: string; route: Route | null; ms: number; requestId: string | null };
export type TranscribeErr = { ok: false; code: string; message: string; status: number; ms: number; timedOut: boolean };
export type TranscribeResult = TranscribeOk | TranscribeErr;

type ErrorEnvelope = { error?: { code?: string; message?: string } };

function headers(extra: Record<string, string> = {}) {
  if (!env.spekoKey) throw new Error("SPEKO_API_KEY is not set");
  return { Authorization: `Bearer ${env.spekoKey}`, "Idempotency-Key": randomUUID(), ...extra };
}

/** POST /v1/stt/transcriptions — multipart, exactly `request` then `audio`. */
export async function transcribe(opts: {
  wav: Uint8Array;
  language: string;
  routing: Routing;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<TranscribeResult> {
  const t0 = performance.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort("timeout"), opts.timeoutMs);
  const onAbort = () => ctrl.abort("cancelled");
  opts.signal?.addEventListener("abort", onAbort);
  try {
    const form = new FormData();
    form.append("request", new Blob([JSON.stringify({ routing: opts.routing, language: opts.language })], { type: "application/json" }));
    form.append("audio", new Blob([opts.wav as BlobPart], { type: "audio/wav" }), "clip.wav");
    const res = await fetch(`${env.routerUrl}/v1/stt/transcriptions`, {
      method: "POST",
      headers: headers(),
      body: form,
      signal: ctrl.signal,
      cache: "no-store",
    });
    const ms = Math.round(performance.now() - t0);
    const body = (await res.json().catch(() => ({}))) as { text?: string; route?: Route } & ErrorEnvelope;
    if (!res.ok) {
      return { ok: false, code: body.error?.code ?? `http_${res.status}`, message: body.error?.message ?? res.statusText, status: res.status, ms, timedOut: false };
    }
    // Prefer the body's route; fall back to the documented mirror headers.
    const hp = res.headers.get("speko-provider");
    const hm = res.headers.get("speko-model");
    const route = body.route?.provider && body.route?.model ? body.route : hp && hm ? { provider: hp, model: hm } : null;
    return { ok: true, text: typeof body.text === "string" ? body.text : "", route, ms, requestId: res.headers.get("speko-request-id") };
  } catch (e) {
    const ms = Math.round(performance.now() - t0);
    const timedOut = ctrl.signal.aborted && ctrl.signal.reason === "timeout";
    return { ok: false, code: timedOut ? "timeout" : "network", message: e instanceof Error ? e.message : String(e), status: 0, ms, timedOut };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onAbort);
  }
}

/**
 * POST /v1/llm/responses with strict json_schema. Returns the `structured_json`
 * output item. `reasoning_effort: "none"` is required with objective `cost`
 * (without it the Router answered 503 in M0).
 */
export async function structuredCompletion(opts: {
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
  maxOutputTokens: number;
  timeoutMs: number;
}): Promise<{ json: unknown; route: Route | null; usage: unknown }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort("timeout"), opts.timeoutMs);
  try {
    const res = await fetch(`${env.routerUrl}/v1/llm/responses`, {
      method: "POST",
      headers: headers({ "Content-Type": "application/json" }),
      signal: ctrl.signal,
      cache: "no-store",
      body: JSON.stringify({
        routing: { mode: "auto", objective: "cost" },
        reasoning_effort: "none",
        input: [
          { type: "message", role: "system", content: [{ type: "text", text: opts.system }] },
          { type: "message", role: "user", content: [{ type: "text", text: opts.user }] },
        ],
        response_format: { type: "json_schema", name: opts.schemaName, schema: opts.schema, strict: true },
        max_output_tokens: opts.maxOutputTokens,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      output?: { type: string; json?: unknown; content?: { type: string; text?: string }[] }[];
      route?: Route;
      usage?: unknown;
    } & ErrorEnvelope;
    if (!res.ok) throw new Error(`llm ${res.status} ${body.error?.code ?? ""} ${body.error?.message ?? ""}`.trim());
    const item = body.output?.find((o) => o.type === "structured_json");
    let json: unknown = item?.json;
    if (json === undefined) {
      // Defensive: some providers may still answer with a text message containing JSON.
      const text = body.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "text")?.text;
      if (text) json = JSON.parse(text);
    }
    if (json === undefined) throw new Error("llm returned no structured output");
    return { json, route: body.route ?? null, usage: body.usage ?? null };
  } finally {
    clearTimeout(timer);
  }
}

/** GET api.speko.dev/v1/usage → balanceUsd (verified M0). null when unavailable. */
export async function getBalanceUsd(timeoutMs = 4000): Promise<number | null> {
  try {
    const res = await fetch(`${env.platformUrl}/v1/usage`, {
      headers: { Authorization: `Bearer ${env.spekoKey}` },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { balanceUsd?: unknown };
    return typeof j.balanceUsd === "number" ? j.balanceUsd : null;
  } catch {
    return null;
  }
}
