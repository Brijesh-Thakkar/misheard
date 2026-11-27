/**
 * Picks the 4 pinned lanes per language tag, using only Speko's own data:
 *   1. POST api.speko.dev/v1/benchmarks  → per-language ranking (public)
 *   2. GET  router.speko.dev/v1/models   → what is routable right now + audio formats
 *
 * Rule (fair, not cherry-picked):
 *   - always include deepgram:nova-3 (the popular default devs actually use)
 *   - fill the remaining slots with the best-ranked models on Speko's board for
 *     that tag, one model per vendor, that are routable and accept 24 kHz mono.
 *
 * Writes lib/lanes.generated.json. Re-run with `npm run sync-lanes`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { ACCENTS } from "../lib/accents";

const ROUTER = "https://router.speko.dev";
const API = "https://api.speko.dev";
const SAMPLE_RATE = 24000;
const FORCED = "deepgram:nova-3";
const LANES = 4;

function loadEnv() {
  try {
    for (const line of readFileSync(".env.local", "utf8").split("\n")) {
      const m = line.match(/^([A-Z_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/\s+#.*$/, "").trim().replace(/^(["'])(.*)\1$/, "$2");
    }
  } catch {}
}

type CatalogModel = {
  id: string;
  provider: string;
  audio_formats?: { encoding: string; sample_rates_hz?: number[]; sample_rate_range_hz?: { min: number | null; max: number | null }; channels?: number[] }[];
};

type BenchModel = { provider: string; model: string; pin: string; rank: number; metrics: Record<string, unknown>; measured?: string };

// Benchmark pins that are spelled differently in the Router catalog (verified in M0).
const ALIASES: Record<string, string> = {
  "xai:stt": "xai:grok-stt",
  "fishaudio:transcribe-1": "fish:transcribe-1",
  "fishaudio:transcribe-1-pro": "fish:transcribe-1-pro",
};

function accepts24kMono(m: CatalogModel): boolean {
  if (!m.audio_formats?.length) return false;
  return m.audio_formats.some((f) => {
    if (f.encoding !== "pcm_s16le") return false;
    if (f.channels && !f.channels.includes(1)) return false;
    if (f.sample_rates_hz) return f.sample_rates_hz.includes(SAMPLE_RATE);
    const r = f.sample_rate_range_hz;
    if (!r || (r.min == null && r.max == null)) return true; // unrestricted
    return (r.min ?? 0) <= SAMPLE_RATE && SAMPLE_RATE <= (r.max ?? Infinity);
  });
}

async function catalog(key: string): Promise<Map<string, CatalogModel>> {
  const out = new Map<string, CatalogModel>();
  for (const q of ["kind=stt&path=batch", "kind=stt"]) {
    const res = await fetch(`${ROUTER}/v1/models?${q}`, { headers: { Authorization: `Bearer ${key}` } });
    if (!res.ok) throw new Error(`models ${q}: ${res.status} ${await res.text()}`);
    const { models } = (await res.json()) as { models: CatalogModel[] };
    for (const m of models) {
      const k = `${m.provider}:${m.id}`;
      if (!out.has(k)) out.set(k, m);
    }
  }
  return out;
}

async function board(tag: string, path: "batch" | "streaming") {
  const res = await fetch(`${API}/v1/benchmarks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ language: tag, modalities: ["stt"], path, objective: "quality", limit: 50, show_excluded: false }),
  });
  if (!res.ok) throw new Error(`benchmarks ${tag}: ${res.status}`);
  const j = (await res.json()) as { stt: { ranked_by: string | null; carried_from?: string; models: BenchModel[] } };
  return j.stt;
}

async function main() {
  loadEnv();
  const key = process.env.SPEKO_API_KEY;
  if (!key) throw new Error("SPEKO_API_KEY missing");
  const cat = await catalog(key);
  const tags = [...new Set(ACCENTS.map((a) => a.tag))];
  const result: Record<string, unknown> = {};

  for (const tag of tags) {
    // Prefer the batch board (we upload a recorded clip). If Speko has no batch
    // measurement for the tag, fall back to its streaming board.
    let path: "batch" | "streaming" = "batch";
    let b = await board(tag, "batch");
    if (!b.ranked_by || !b.models.some((m) => Object.values(m.metrics ?? {}).some((v) => typeof v === "number"))) {
      path = "streaming";
      b = await board(tag, "streaming");
    }
    const usable = b.models
      .map((m) => ({ ...m, routerPin: ALIASES[m.pin] ?? m.pin }))
      .filter((m) => {
        const c = cat.get(m.routerPin);
        return c && accepts24kMono(c);
      });

    const picked: typeof usable = [];
    const forced = usable.find((m) => m.routerPin === FORCED);
    if (forced) picked.push(forced);
    for (const m of usable) {
      if (picked.length >= LANES) break;
      const vendor = m.routerPin.split(":")[0];
      if (picked.some((p) => p.routerPin.split(":")[0] === vendor)) continue;
      picked.push(m);
    }
    picked.sort((a, b2) => a.rank - b2.rank);

    const axis = b.ranked_by ?? "";
    result[tag] = {
      board: { path, rankedBy: axis, carriedFrom: b.carried_from ?? null, size: b.models.length },
      lanes: picked.map((m) => {
        const [provider, ...rest] = m.routerPin.split(":");
        const metric = m.metrics?.[axis];
        return {
          provider,
          model: rest.join(":"),
          benchRank: m.rank,
          benchMetric: typeof metric === "number" ? metric : null,
          benchAxis: axis,
          measured: m.measured ?? null,
        };
      }),
    };
    console.log(`${tag} [${path}/${axis}, ${b.models.length} on board]: ` + picked.map((m) => `#${m.rank} ${m.routerPin}`).join(", "));
  }

  writeFileSync(
    "lib/lanes.generated.json",
    JSON.stringify({ generatedAt: new Date().toISOString(), sampleRateHz: SAMPLE_RATE, tags: result }, null, 2) + "\n",
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
