// Isomorphic WAV helpers (browser encodes, server validates — the server never converts).

/** Wrap raw little-endian 16-bit mono PCM in a canonical 44-byte WAV header. */
export function wavFromPcm16(pcm: Uint8Array, sampleRate: number): Uint8Array {
  const out = new Uint8Array(44 + pcm.length - (pcm.length % 2));
  out.set(encodeWav(new Float32Array(0), sampleRate).subarray(0, 44));
  out.set(pcm.subarray(0, out.length - 44), 44);
  const v = new DataView(out.buffer);
  v.setUint32(4, out.length - 8, true);
  v.setUint32(40, out.length - 44, true);
  return out;
}

/** Encode mono float samples [-1, 1] as a 16-bit PCM WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(buf);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  v.setUint32(4, 36 + dataBytes, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, dataBytes, true);
  let o = 44;
  for (let i = 0; i < samples.length; i++, o += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

export type WavInfo = {
  format: number;
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
  dataOffset: number;
  dataBytes: number;
  durationSec: number;
  /** header sizes agree with the bytes actually present */
  exact: boolean;
};

/** Parse a RIFF/WAVE header. Returns null if it isn't a well-formed WAV. */
export function parseWav(bytes: Uint8Array): WavInfo | null {
  if (bytes.length < 44) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let o = 12;
  let fmt: Omit<WavInfo, "dataOffset" | "dataBytes" | "durationSec" | "exact"> | null = null;
  while (o + 8 <= bytes.length) {
    const id = tag(o);
    const size = v.getUint32(o + 4, true);
    const body = o + 8;
    if (id === "fmt ") {
      if (size < 16 || body + 16 > bytes.length) return null;
      fmt = {
        format: v.getUint16(body, true),
        channels: v.getUint16(body + 2, true),
        sampleRate: v.getUint32(body + 4, true),
        bitsPerSample: v.getUint16(body + 14, true),
      };
    } else if (id === "data") {
      if (!fmt) return null;
      const dataBytes = Math.min(size, bytes.length - body);
      const bytesPerSec = fmt.sampleRate * fmt.channels * (fmt.bitsPerSample / 8);
      const exact = size === bytes.length - body && v.getUint32(4, true) === bytes.length - 8;
      return { ...fmt, dataOffset: body, dataBytes, durationSec: bytesPerSec ? dataBytes / bytesPerSec : 0, exact };
    }
    o = body + size + (size % 2);
  }
  return null;
}

/** Peak absolute amplitude of 16-bit mono PCM data, 0..1. */
export function peakLevel(bytes: Uint8Array, info: WavInfo): number {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let peak = 0;
  const end = info.dataOffset + info.dataBytes - 1;
  for (let o = info.dataOffset; o < end; o += 2) {
    const s = Math.abs(v.getInt16(o, true));
    if (s > peak) peak = s;
  }
  return peak / 32768;
}
