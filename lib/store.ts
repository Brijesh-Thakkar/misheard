// Run records (private to their /r/[id] link) + public aggregates (no names, no phrases).
import { nanoid } from "nanoid";
import { kvGet, kvHgetall, kvHincr, kvSet } from "./kv";
import type { RunRecord } from "./types";

const RUN_TTL = 60 * 60 * 24 * 30;

export async function saveRun(record: RunRecord): Promise<string | null> {
  try {
    const id = nanoid(8);
    await kvSet(`run:${id}`, { ...record, id }, RUN_TTL);
    if (!record.preset) await updateLeaderboard(record);
    return id;
  } catch (e) {
    console.error("saveRun failed", e);
    return null;
  }
}

export async function getRun(id: string): Promise<RunRecord | null> {
  if (!/^[A-Za-z0-9_-]{6,12}$/.test(id)) return null;
  try {
    return await kvGet<RunRecord>(`run:${id}`);
  } catch {
    return null;
  }
}

/**
 * Aggregates only. Mismatch runs (user didn't say what they typed) are excluded so
 * they can't drag a provider's average down unfairly.
 */
async function updateLeaderboard(r: RunRecord) {
  if (r.verdict !== "ok") return;
  const scored = r.lanes.filter((l) => l.accuracy != null);
  if (!scored.length) return;
  const avg = scored.reduce((s, l) => s + l.accuracy!, 0) / scored.length;

  const accent: Record<string, number> = { [`${r.accent}|sum`]: avg, [`${r.accent}|n`]: 1 };
  const model: Record<string, number> = {};
  const accentModel: Record<string, number> = {};
  for (const l of scored) {
    if (l.kind !== "pinned" || !l.provider || !l.model) continue;
    const pm = `${l.provider}/${l.model}`;
    model[`${pm}|sum`] = l.accuracy!;
    model[`${pm}|n`] = 1;
    accentModel[`${r.accent}#${pm}|sum`] = l.accuracy!;
    accentModel[`${r.accent}#${pm}|n`] = 1;
  }
  const writes: Promise<void>[] = [kvHincr("lb:accent", accent), kvHincr("lb:model", model), kvHincr("lb:accent_model", accentModel)];
  if (r.state) writes.push(kvHincr("lb:state", { [`${r.state}|sum`]: avg, [`${r.state}|n`]: 1 }));

  // Speko-pick win rate: did the auto lane score at least as well as the best pinned lane?
  const auto = r.lanes.find((l) => l.kind === "auto");
  const bestPinned = Math.max(...r.lanes.filter((l) => l.kind === "pinned" && l.accuracy != null).map((l) => l.accuracy!));
  if (r.spekoPick && auto?.accuracy != null && Number.isFinite(bestPinned)) {
    writes.push(kvHincr("lb:pick", { [`${r.accent}|n`]: 1, [`${r.accent}|wins`]: auto.accuracy >= bestPinned ? 1 : 0 }));
  }
  await Promise.all(writes);
}

export type Agg = { key: string; avg: number; n: number };

function fold(h: Record<string, number>): Agg[] {
  const out = new Map<string, { sum: number; n: number }>();
  for (const [k, v] of Object.entries(h)) {
    const i = k.lastIndexOf("|");
    const key = k.slice(0, i);
    const f = k.slice(i + 1);
    const e = out.get(key) ?? { sum: 0, n: 0 };
    if (f === "sum") e.sum = v;
    if (f === "n") e.n = v;
    out.set(key, e);
  }
  return [...out].filter(([, e]) => e.n > 0).map(([key, e]) => ({ key, avg: e.sum / e.n, n: e.n }));
}

export async function getLeaderboard() {
  const [accent, model, accentModel, state, pick] = await Promise.all(
    ["lb:accent", "lb:model", "lb:accent_model", "lb:state", "lb:pick"].map((k) => kvHgetall(k).catch(() => ({}))),
  );
  const pickRows = new Map<string, { n: number; wins: number }>();
  for (const [k, v] of Object.entries(pick)) {
    const [a, f] = k.split("|");
    const e = pickRows.get(a) ?? { n: 0, wins: 0 };
    if (f === "n") e.n = v;
    if (f === "wins") e.wins = v;
    pickRows.set(a, e);
  }
  return {
    accents: fold(accent).sort((a, b) => a.avg - b.avg),
    models: fold(model).sort((a, b) => b.avg - a.avg),
    accentModels: fold(accentModel),
    states: fold(state).sort((a, b) => a.avg - b.avg),
    pick: [...pickRows].map(([accent, e]) => ({ accent, ...e })),
  };
}
