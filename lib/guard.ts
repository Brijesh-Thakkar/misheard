// Guardrails: kill switch, per-IP limits + cooldown, global daily cap, low-credit flip.
import { createHash } from "node:crypto";
import { env } from "./env";
import { addDaily, cleanSource, dayKey, deviceClass, track } from "./funnel";
import { kvGet, kvIncr, kvIsDurable, kvSet, kvSetNx } from "./kv";
import { getBalanceUsd } from "./speko";
import type { RunRecord } from "./types";

const DAY = 60 * 60 * 26;
const COOLDOWN_SEC = 15;

export type Status = {
  mode: "live" | "replay";
  banner: "cooling" | "busy" | null;
  reason: string | null;
  runsToday: number;
  maxRunsPerDay: number;
};

function clientIp(req: Request): string {
  const xf = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return xf || req.headers.get("x-real-ip") || "local";
}

/** Never store raw IPs — a daily-salted hash is enough for rate limiting. */
function ipKey(req: Request, day: string): string {
  return createHash("sha256").update(`${day}:${env.adminToken}:${clientIp(req)}`).digest("hex").slice(0, 20);
}

async function cachedBalance(): Promise<number | null> {
  const c = await kvGet<{ v: number | null }>("cache:balance").catch(() => null);
  if (c) return c.v;
  const v = await getBalanceUsd();
  await kvSet("cache:balance", { v }, 300).catch(() => {});
  return v;
}

export async function getStatus(): Promise<Status> {
  const day = dayKey();
  const runsToday = (await kvGet<number>(`runs:${day}`).catch(() => 0)) ?? 0;
  const base = { runsToday: Number(runsToday), maxRunsPerDay: env.maxRunsPerDay };
  if (env.demoMode === "replay") return { ...base, mode: "replay", banner: "cooling", reason: "kill_switch" };
  if (!env.spekoKey) return { ...base, mode: "replay", banner: "cooling", reason: "no_key" };
  // In production, caps need a shared store; per-instance memory can't enforce them.
  if (process.env.NODE_ENV === "production" && !kvIsDurable()) return { ...base, mode: "replay", banner: "cooling", reason: "no_store" };
  if (base.runsToday >= env.maxRunsPerDay) return { ...base, mode: "replay", banner: "cooling", reason: "daily_cap" };
  const bal = await cachedBalance();
  if (bal != null && bal < env.lowCreditUsd) return { ...base, mode: "replay", banner: "cooling", reason: "low_credit" };
  return { ...base, mode: "live", banner: base.runsToday >= env.maxRunsPerDay * 0.8 ? "busy" : null, reason: null };
}

const COOL_MSG = "the live arena is cooling down — here are the preset runs.";

/** Reserves a run slot (counted up-front so parallel requests can't overshoot the caps). */
export async function checkRunAllowed(req: Request): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    const status = await getStatus();
    if (status.mode === "replay") return { ok: false, reason: COOL_MSG };
    const day = dayKey();
    const ip = ipKey(req, day);
    if (!(await kvSetNx(`cd:${ip}`, COOLDOWN_SEC))) return { ok: false, reason: "one run every 15 seconds — enjoy a preset meanwhile." };
    const mine = await kvIncr(`ipday:${day}:${ip}`, 1, DAY);
    if (mine > env.runsPerIpPerDay) return { ok: false, reason: `that's your ${env.runsPerIpPerDay} live runs for today — presets are unlimited.` };
    const all = await kvIncr(`runs:${day}`, 1, DAY);
    if (all > env.maxRunsPerDay) return { ok: false, reason: COOL_MSG };
    return { ok: true };
  } catch (e) {
    // If the guard store is down, fail closed to presets — never an error screen.
    console.error("guard failed", e);
    return { ok: false, reason: COOL_MSG };
  }
}

export async function recordRun(req: Request, record: RunRecord, durationSec: number, source: string, viaShare: boolean) {
  const device = deviceClass(req.headers.get("user-agent"));
  const calls = record.lanes.length;
  const billedSec = Math.ceil(durationSec) * record.lanes.filter((l) => l.status === "ok" || l.error === "timeout").length;
  await Promise.all([
    track("run_done", source, device),
    viaShare ? track("shared_run_done", source, device) : Promise.resolve(),
    addDaily({
      stt_calls: calls,
      stt_seconds: billedSec,
      judge_calls: 1,
      [`runs_accent|${record.accent}`]: 1,
      [`pick_n|${record.accent}`]: record.spekoPick ? 1 : 0,
      [`pick_win|${record.accent}`]: spekoWon(record) ? 1 : 0,
    }),
  ]).catch(() => {});
}

export function spekoWon(r: RunRecord): boolean {
  const auto = r.lanes.find((l) => l.kind === "auto");
  const pinned = r.lanes.filter((l) => l.kind === "pinned" && l.accuracy != null).map((l) => l.accuracy!);
  return !!r.spekoPick && auto?.accuracy != null && pinned.length > 0 && auto.accuracy >= Math.max(...pinned);
}

export { cleanSource };
