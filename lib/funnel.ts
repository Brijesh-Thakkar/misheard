// Daily funnel counters, broken down by source (ref/utm) and device class.
import { kvHgetall, kvHincr } from "./kv";

export const FUNNEL = ["view", "preset_played", "mic_granted", "run_done", "share_clicked", "shared_view", "shared_run_done"] as const;
export type FunnelEvent = (typeof FUNNEL)[number];

const DAY_TTL = 60 * 60 * 24 * 90;

/** Calendar day in IST (the audience is in India). */
export function dayKey(d = new Date()): string {
  return new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

export function cleanSource(s: unknown): string {
  const v = typeof s === "string" ? s.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24) : "";
  return v || "direct";
}

export function deviceClass(ua: string | null): "inapp" | "mobile" | "desktop" {
  const u = ua ?? "";
  if (/LinkedInApp|Twitter|TwitterAndroid|Instagram|FBAN|FBAV|FB_IAB|Snapchat|Line\/|WhatsApp|; wv\)/i.test(u)) return "inapp";
  if (/Mobi|Android|iPhone|iPad/i.test(u)) return "mobile";
  return "desktop";
}

export async function track(event: FunnelEvent, source: string, device: string, day = dayKey()) {
  try {
    await kvHincr(`f:${day}`, { [`${event}|${cleanSource(source)}|${device}`]: 1 }, DAY_TTL);
  } catch (e) {
    console.error("funnel track failed", e);
  }
}

export async function addDaily(fields: Record<string, number>, day = dayKey()) {
  try {
    await kvHincr(`d:${day}`, fields, DAY_TTL);
  } catch {}
}

export async function readDay(day: string) {
  const [funnel, daily] = await Promise.all([kvHgetall(`f:${day}`), kvHgetall(`d:${day}`)]);
  return { funnel, daily };
}
