// Preset clips: cached real runs replayed at zero credit cost.
// Sources: admin-saved presets in KV (with the admin's own audio) + bundled JSON in public/presets.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { kvGet, kvSet } from "./kv";
import type { RunRecord } from "./types";

export type Preset = { slot: string; label: string; record: RunRecord; hasAudio: boolean };

export const PRESET_SLOTS = [
  { slot: "delhi-hinglish", label: "Delhi Hinglish" },
  { slot: "chennai-tanglish", label: "Chennai Tanglish" },
  { slot: "mumbai-fast", label: "Mumbai fast English" },
] as const;

async function bundled(): Promise<Preset[]> {
  try {
    const dir = path.join(process.cwd(), "public", "presets");
    const files = (await readdir(dir)).filter((f) => f.endsWith(".json"));
    const out: Preset[] = [];
    for (const f of files) {
      const j = JSON.parse(await readFile(path.join(dir, f), "utf8")) as { slot: string; label: string; record: RunRecord };
      const hasAudio = await readFile(path.join(dir, `${j.slot}.wav`)).then(() => true, () => false);
      out.push({ slot: j.slot, label: j.label, record: { ...j.record, preset: j.slot }, hasAudio });
    }
    return out;
  } catch {
    return [];
  }
}

export async function listPresets(): Promise<Preset[]> {
  const stored = await Promise.all(
    PRESET_SLOTS.map(async (p): Promise<Preset | null> => {
      const r = await kvGet<{ label: string; record: RunRecord }>(`preset:${p.slot}`).catch(() => null);
      return r ? { slot: p.slot, label: r.label, record: { ...r.record, preset: p.slot }, hasAudio: true } : null;
    }),
  );
  const kv = stored.filter((x): x is Preset => !!x);
  const files = (await bundled()).filter((b) => !kv.some((k) => k.slot === b.slot));
  // Admin-recorded slots first (in slot order), then bundled ones.
  return [...kv, ...files];
}

export async function savePreset(slot: string, label: string, record: RunRecord, wav: Uint8Array) {
  const clean: RunRecord = { ...record, state: null, preset: slot };
  await kvSet(`preset:${slot}`, { label, record: clean });
  await kvSet(`preset_audio:${slot}`, Buffer.from(wav).toString("base64"));
}

export async function presetAudio(slot: string): Promise<Uint8Array | null> {
  const b64 = await kvGet<string>(`preset_audio:${slot}`).catch(() => null);
  if (b64) return new Uint8Array(Buffer.from(b64, "base64"));
  try {
    return new Uint8Array(await readFile(path.join(process.cwd(), "public", "presets", `${slot.replace(/[^a-z0-9-]/g, "")}.wav`)));
  } catch {
    return null;
  }
}
