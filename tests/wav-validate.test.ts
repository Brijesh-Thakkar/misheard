import { describe, expect, it } from "vitest";
import { isBlocked } from "../lib/moderate";
import { validateAudio, validateReference } from "../lib/validate";
import { encodeWav, parseWav, wavFromPcm16 } from "../lib/wav";

function tone(sec: number, rate = 24000, amp = 0.5) {
  const s = new Float32Array(Math.round(sec * rate));
  for (let i = 0; i < s.length; i++) s[i] = amp * Math.sin((2 * Math.PI * 220 * i) / rate);
  return s;
}

describe("wav", () => {
  it("round-trips header fields", () => {
    const w = encodeWav(tone(1), 24000);
    const info = parseWav(w)!;
    expect(info).toMatchObject({ format: 1, channels: 1, sampleRate: 24000, bitsPerSample: 16, exact: true });
    expect(info.durationSec).toBeCloseTo(1, 3);
  });
  it("wavFromPcm16 matches encodeWav layout", () => {
    const w = encodeWav(tone(0.5), 24000);
    expect(wavFromPcm16(w.subarray(44), 24000)).toEqual(w);
  });
  it("flags placeholder sizes as not exact", () => {
    const w = encodeWav(tone(1), 24000);
    new DataView(w.buffer).setUint32(40, 0xffffffff, true);
    expect(parseWav(w)!.exact).toBe(false);
  });
});

describe("validateAudio", () => {
  it("accepts a 3 s 24 kHz clip", () => expect(validateAudio(encodeWav(tone(3), 24000)).ok).toBe(true));
  it("rejects 16 kHz (server never converts)", () => expect(validateAudio(encodeWav(tone(3, 16000), 16000)).ok).toBe(false));
  it("rejects silence", () => {
    const r = validateAudio(encodeWav(new Float32Array(24000 * 2), 24000));
    expect(!r.ok && r.rej.code).toBe("silence");
  });
  it("rejects > 6 s", () => {
    const r = validateAudio(encodeWav(tone(7), 24000));
    expect(!r.ok && r.rej.code).toBe("too_long");
  });
  it("rejects too short", () => {
    const r = validateAudio(encodeWav(tone(0.2), 24000));
    expect(!r.ok && r.rej.code).toBe("too_short");
  });
  it("rejects non-wav", () => expect(validateAudio(new Uint8Array(1000)).ok).toBe(false));
});

describe("reference + moderation", () => {
  it("trims and caps", () => {
    expect(validateReference("  Brijesh   from IIT ")).toEqual({ ok: true, reference: "Brijesh from IIT" });
    expect(validateReference("x".repeat(71)).ok).toBe(false);
    expect(validateReference("   ").ok).toBe(false);
  });
  it("blocks slurs incl. leetspeak, allows normal names", () => {
    expect(isBlocked("you ch0tiya")).toBe(true);
    expect(isBlocked("Brijesh from IIT Jodhpur, chai near Sardarpura")).toBe(false);
    expect(isBlocked("Dikshit from Essex")).toBe(false);
  });
});
