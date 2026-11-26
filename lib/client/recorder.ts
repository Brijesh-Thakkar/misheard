"use client";
// Mic capture → MediaRecorder (webm/opus on Chrome, mp4/aac on iOS) → decode with
// Web Audio → resample to 24 kHz mono → 16-bit WAV. The server never converts.
import { encodeWav } from "../wav";

export const TARGET_RATE = 24000;
export const MAX_SECONDS = 6;

export function micSupported(): boolean {
  return typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof window.MediaRecorder !== "undefined" && !!(window.AudioContext || (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext);
}

function pickMime(): string | undefined {
  const c = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/mp4;codecs=mp4a.40.2", "audio/ogg;codecs=opus"];
  return c.find((m) => MediaRecorder.isTypeSupported?.(m));
}

function newCtx(): AudioContext {
  const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  return new C();
}

export class Recorder {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  analyser: AnalyserNode | null = null;

  /** Ask for the mic once; keeps the stream open for the session. */
  async init(): Promise<void> {
    if (this.stream) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    this.ctx = newCtx();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    src.connect(this.analyser);
  }

  get ready() {
    return !!this.stream;
  }

  start() {
    if (!this.stream) throw new Error("mic not ready");
    void this.ctx?.resume();
    const mime = pickMime();
    this.chunks = [];
    this.rec = new MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined);
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.start(100);
    this.startedAt = performance.now();
  }

  elapsed(): number {
    return this.rec?.state === "recording" ? (performance.now() - this.startedAt) / 1000 : 0;
  }

  /** Stop and return a 24 kHz mono 16-bit WAV (≤ 6 s), plus its duration. */
  async stop(): Promise<{ wav: Uint8Array; seconds: number } | null> {
    const rec = this.rec;
    if (!rec || rec.state === "inactive") return null;
    const done = new Promise<void>((r) => (rec.onstop = () => r()));
    rec.stop();
    await done;
    const blob = new Blob(this.chunks, { type: rec.mimeType || "audio/webm" });
    if (blob.size < 500) return null;
    const buf = await blob.arrayBuffer();
    const decoded = await new Promise<AudioBuffer>((res, rej) => {
      // Callback form for older Safari.
      const p = this.ctx!.decodeAudioData(buf, res, rej);
      if (p && typeof (p as Promise<AudioBuffer>).then === "function") (p as Promise<AudioBuffer>).then(res, rej);
    });
    const seconds = Math.min(decoded.duration, MAX_SECONDS);
    const length = Math.max(1, Math.round(seconds * TARGET_RATE));
    const off = new OfflineAudioContext(1, length, TARGET_RATE); // 1 channel → downmix
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start();
    const rendered = await off.startRendering();
    return { wav: encodeWav(rendered.getChannelData(0), TARGET_RATE), seconds };
  }

  dispose() {
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close();
    this.stream = null;
    this.ctx = null;
    this.analyser = null;
  }
}
