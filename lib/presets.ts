// Preset clips: cached real runs replayed at zero credit cost.
// Sources: admin-saved presets in KV (with the admin's own audio) + bundled JSON (lib/bundled-presets.ts).
import { BUNDLED_PRESETS } from "./bundled-presets";
import { kvGet, kvSet } from "./kv";
import type { RunRecord } from "./types";

export type Preset = { slot: string; label: string; record: RunRecord; hasAudio: boolean };

export const PRESET_SLOTS = [
  { slot: "delhi-hinglish", label: "Delhi Hinglish" },
  { slot: "chennai-tanglish", label: "Chennai Tanglish" },
  { slot: "mumbai-fast", label: "Mumbai fast English" },
] as const;

function bundled(): Preset[] {
  // Bundled presets carry no audio (we don't ship anyone's voice in the repo).
  return BUNDLED_PRESETS.map((j) => ({ slot: j.slot, label: j.label, record: { ...j.record, preset: j.slot }, hasAudio: false }));
}

export async function listPresets(): Promise<Preset[]> {
  const stored = await Promise.all(
    PRESET_SLOTS.map(async (p): Promise<Preset | null> => {
      const r = await kvGet<{ label: string; record: RunRecord }>(`preset:${p.slot}`).catch(() => null);
      return r ? { slot: p.slot, label: r.label, record: { ...r.record, preset: p.slot }, hasAudio: true } : null;
    }),
  );
  const kv = stored.filter((x): x is Preset => !!x);
  const files = bundled().filter((b) => !kv.some((k) => k.slot === b.slot));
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
  return b64 ? new Uint8Array(Buffer.from(b64, "base64")) : null;
}
