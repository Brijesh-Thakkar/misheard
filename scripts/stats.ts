/**
 * Launch funnel from Redis, for reporting.
 *
 *   npx tsx scripts/stats.ts                 # report since the launch cutoff
 *   npx tsx scripts/stats.ts --since "2026-11-30 12:30"
 *   npx tsx scripts/stats.ts --snapshot      # store today's counters + balance as the baseline (run AT the cutoff)
 *
 * Excludes:
 *   - test sources: ref=smoketest, ref=demo_video (override with --exclude a,b,c)
 *   - every day before the cutoff day
 *   - on the cutoff day, whatever had been counted before the cutoff (the --snapshot baseline is subtracted;
 *     funnel counters are per-day totals with no timestamps, so this baseline is the only way to split a day)
 *
 * Read-only except --snapshot, which writes f_base:{day} (never touches app keys).
 */
import { readFileSync } from "node:fs";
import { Redis } from "@upstash/redis";

for (const line of readFileSync(".env.local", "utf8").split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/\s+#.*$/, "").trim().replace(/^(["'])(.*)\1$/, "$2");
}

const FUNNEL = ["view", "preset_played", "mic_granted", "run_done", "share_clicked", "shared_view", "shared_run_done"] as const;
const LABEL: Record<string, string> = {
  view: "views",
  preset_played: "preset plays",
  mic_granted: "mic granted",
  run_done: "runs",
  share_clicked: "share clicks",
  shared_view: "shared-page views",
  shared_run_done: "shared-page runs",
};
const IST_MS = 330 * 60_000;
const DEFAULT_CUTOFF = "2026-11-30 12:30"; // IST — launch / end of own testing

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const exclude = new Set((arg("--exclude") ?? "smoketest,demo_video").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));

/** "YYYY-MM-DD HH:MM" in IST → epoch ms */
function parseIst(s: string): number {
  const m = s.trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})$/);
  if (!m) throw new Error(`--since must look like "2026-11-30 12:30" (IST), got "${s}"`);
  return Date.parse(`${m[1]}T${m[2]}:${m[3]}:00+05:30`);
}
const istDay = (ms: number) => new Date(ms + IST_MS).toISOString().slice(0, 10);
const istStr = (ms: number) => new Date(ms + IST_MS).toISOString().replace("T", " ").slice(0, 16) + " IST";

const redis = new Redis({ url: process.env.UPSTASH_REDIS_REST_URL!, token: process.env.UPSTASH_REDIS_REST_TOKEN! });

async function balanceUsd(): Promise<number | null> {
  try {
    const res = await fetch("https://api.speko.dev/v1/usage", { headers: { Authorization: `Bearer ${process.env.SPEKO_API_KEY}` } });
    const j = (await res.json()) as { balanceUsd?: number };
    return typeof j.balanceUsd === "number" ? j.balanceUsd : null;
  } catch {
    return null;
  }
}

async function hash(key: string): Promise<Record<string, number>> {
  const h = (await redis.hgetall<Record<string, string | number>>(key)) ?? {};
  return Object.fromEntries(Object.entries(h).map(([k, v]) => [k, Number(v)]));
}

async function snapshot() {
  const now = Date.now();
  const day = istDay(now);
  const [counters, bal] = await Promise.all([hash(`f:${day}`), balanceUsd()]);
  await redis.set(`f_base:${day}`, { at: now, counters, balanceUsd: bal });
  console.log(`baseline for ${day} stored at ${istStr(now)}: ${Object.values(counters).reduce((a, b) => a + b, 0)} events, balance ${bal == null ? "—" : `$${bal.toFixed(4)}`}`);
}

async function report() {
  const cutoff = parseIst(arg("--since") ?? DEFAULT_CUTOFF);
  const now = Date.now();
  const days: string[] = [];
  for (let t = Date.parse(`${istDay(cutoff)}T00:00:00+05:30`); t <= now; t += 86_400_000) days.push(istDay(t));

  // event → source → device → count
  const data: Record<string, Record<string, Record<string, number>>> = {};
  const notes: string[] = [];
  let baseBalance: number | null = null;
  for (const day of days) {
    const counters = await hash(`f:${day}`);
    if (day === istDay(cutoff)) {
      const base = await redis.get<{ at: number; counters: Record<string, number>; balanceUsd: number | null }>(`f_base:${day}`);
      if (base) {
        for (const [k, v] of Object.entries(base.counters)) counters[k] = (counters[k] ?? 0) - Number(v);
        baseBalance = base.balanceUsd;
        notes.push(`${day}: subtracted the baseline taken at ${istStr(base.at)}`);
        if (Math.abs(base.at - cutoff) > 10 * 60_000) notes.push(`  ⚠ baseline was taken ${Math.round((base.at - cutoff) / 60_000)} min from the cutoff — events in between are ${base.at > cutoff ? "missing" : "included"}`);
      } else {
        notes.push(`${day}: ⚠ no baseline (run --snapshot at the cutoff) — counting the whole day minus excluded sources`);
      }
    }
    for (const [k, v] of Object.entries(counters)) {
      const [ev, src, dev] = k.split("|");
      if (!v || exclude.has(src)) continue;
      ((data[ev] ??= {})[src] ??= {})[dev] = (data[ev][src][dev] ?? 0) + v;
    }
  }

  const total = (ev: string, f: (src: string, dev: string) => boolean = () => true) =>
    Object.entries(data[ev] ?? {}).reduce((s, [src, devs]) => s + Object.entries(devs).reduce((t, [dev, n]) => t + (f(src, dev) ? n : 0), 0), 0);
  const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : "—");
  const kf = (f?: (src: string, dev: string) => boolean) => {
    const runs = total("run_done", f);
    return runs ? (total("shared_run_done", f) / runs).toFixed(2) : "—";
  };
  const pad = (s: string | number, n: number) => String(s).padStart(n);

  console.log(`\nmisheard funnel — since ${istStr(cutoff)} (to ${istStr(now)})`);
  console.log(`excluded sources: ${[...exclude].join(", ") || "none"}`);
  for (const n of notes) console.log(n);

  // Overall funnel
  console.log(`\n${"step".padEnd(20)}${pad("count", 8)}${pad("vs prev", 10)}`);
  FUNNEL.forEach((ev, i) => console.log(`${LABEL[ev].padEnd(20)}${pad(total(ev), 8)}${pad(i ? pct(total(ev), total(FUNNEL[i - 1])) : "", 10)}`));
  console.log(`${"k-factor".padEnd(20)}${pad(kf(), 8)}   (shared-page runs / runs)`);

  // By source
  const sources = [...new Set(Object.values(data).flatMap((m) => Object.keys(m)))].sort((a, b) => total("view", (s) => s === b) - total("view", (s) => s === a));
  if (sources.length) {
    console.log(`\nby source\n${"step".padEnd(20)}${sources.map((s) => pad(s, 11)).join("")}`);
    FUNNEL.forEach((ev) => console.log(`${LABEL[ev].padEnd(20)}${sources.map((s) => pad(total(ev, (src) => src === s), 11)).join("")}`));
    console.log(`${"k-factor".padEnd(20)}${sources.map((s) => pad(kf((src) => src === s), 11)).join("")}`);
  }

  // In-app vs normal browser
  const groups: [string, (d: string) => boolean][] = [
    ["in-app", (d) => d === "inapp"],
    ["normal", (d) => d !== "inapp"],
    ["  mobile", (d) => d === "mobile"],
    ["  desktop", (d) => d === "desktop"],
  ];
  console.log(`\nin-app vs normal browser\n${"step".padEnd(20)}${groups.map(([g]) => pad(g.trim(), 11)).join("")}`);
  FUNNEL.forEach((ev) => console.log(`${LABEL[ev].padEnd(20)}${groups.map(([, f]) => pad(total(ev, (_s, d) => f(d)), 11)).join("")}`));
  console.log(`${"k-factor".padEnd(20)}${groups.map(([, f]) => pad(kf((_s, d) => f(d)), 11)).join("")}`);

  // Cross-check: run records saved after the cutoff (all sources — records don't carry ref).
  const keys = await redis.keys("run:*");
  const recs = (await Promise.all(keys.map((k) => redis.get<{ createdAt: number; accent: string }>(k)))).filter((r): r is { createdAt: number; accent: string } => !!r && r.createdAt >= cutoff);
  const byAccent = recs.reduce<Record<string, number>>((m, r) => ((m[r.accent] = (m[r.accent] ?? 0) + 1), m), {});
  console.log(`\nrun records saved since cutoff: ${recs.length}${recs.length ? ` (${Object.entries(byAccent).map(([a, n]) => `${a} ${n}`).join(", ")})` : ""}  — includes every source`);

  const bal = await balanceUsd();
  console.log(`\nspeko balance: ${bal == null ? "—" : `$${bal.toFixed(4)}`}${bal != null && baseBalance != null ? `  (spent since cutoff: $${(baseBalance - bal).toFixed(4)})` : ""}`);
}

(process.argv.includes("--snapshot") ? snapshot() : report()).catch((e) => {
  console.error(e);
  process.exit(1);
});
