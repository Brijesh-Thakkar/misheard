import { accentById, isState } from "./accents";
import { LIMITS } from "./env";
import { isBlocked } from "./moderate";
import type { RunEvent } from "./types";
import { parseWav, peakLevel } from "./wav";

type Rejected = Extract<RunEvent, { type: "rejected" }>;

export type ValidInput = { wav: Uint8Array; reference: string; accent: string; tag: string; state: string | null; durationSec: number };

export function validateReference(raw: unknown): { ok: true; reference: string } | { ok: false; rej: Rejected } {
  const reference = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (!reference) return { ok: false, rej: { type: "rejected", code: "bad_input", message: "type the phrase you're going to say first." } };
  if (reference.length > LIMITS.maxReferenceChars)
    return { ok: false, rej: { type: "rejected", code: "bad_input", message: `keep it under ${LIMITS.maxReferenceChars} characters.` } };
  if (isBlocked(reference))
    return { ok: false, rej: { type: "rejected", code: "moderation", message: "let's keep it friendly — try your name, your city and a local word." } };
  return { ok: true, reference };
}

/** Validates a 24 kHz mono 16-bit PCM WAV. The server never converts audio. */
export function validateAudio(bytes: Uint8Array): { ok: true; durationSec: number } | { ok: false; rej: Rejected } {
  if (bytes.length > LIMITS.maxAudioBytes) return { ok: false, rej: { type: "rejected", code: "too_long", message: "that clip is too long — 6 seconds max." } };
  const info = parseWav(bytes);
  if (!info || !info.exact || info.format !== 1 || info.channels !== 1 || info.bitsPerSample !== 16 || info.sampleRate !== LIMITS.sampleRateHz)
    return { ok: false, rej: { type: "rejected", code: "bad_audio", message: "your browser sent audio we can't read. try the preset clips." } };
  if (info.durationSec > LIMITS.maxAudioSeconds) return { ok: false, rej: { type: "rejected", code: "too_long", message: "that clip is too long — 6 seconds max." } };
  if (info.durationSec < LIMITS.minAudioSeconds) return { ok: false, rej: { type: "rejected", code: "too_short", message: "didn't catch that — hold the button while you speak." } };
  if (peakLevel(bytes, info) < 0.02) return { ok: false, rej: { type: "rejected", code: "silence", message: "didn't catch that — it was silent. check your mic and try again." } };
  return { ok: true, durationSec: info.durationSec };
}

export function validateRunInput(f: { audio: Uint8Array; reference: unknown; accent: unknown; state: unknown }):
  | { ok: true; input: ValidInput }
  | { ok: false; rej: Rejected } {
  const accent = typeof f.accent === "string" ? accentById(f.accent) : undefined;
  if (!accent) return { ok: false, rej: { type: "rejected", code: "bad_input", message: "pick an accent first." } };
  const ref = validateReference(f.reference);
  if (!ref.ok) return ref;
  const a = validateAudio(f.audio);
  if (!a.ok) return a;
  const state = typeof f.state === "string" && isState(f.state) ? f.state : null;
  return { ok: true, input: { wav: f.audio, reference: ref.reference, accent: accent.id, tag: accent.tag, state, durationSec: a.durationSec } };
}
