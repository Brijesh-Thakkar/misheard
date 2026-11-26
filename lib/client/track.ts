"use client";
// Funnel attribution: the first ?ref / ?utm_source we see in this session sticks.
import type { FunnelEvent } from "../funnel";

const KEY = "misheard:src";
const SHARE = "misheard:via_share";

function store(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function initSource(): string {
  const s = store();
  const q = new URLSearchParams(window.location.search);
  const fromUrl = q.get("ref") || q.get("utm_source");
  const existing = s?.getItem(KEY);
  const src = (existing || fromUrl || "direct").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24) || "direct";
  try {
    s?.setItem(KEY, src);
    if (q.get("via") === "share") s?.setItem(SHARE, "1");
  } catch {}
  return src;
}

export function source(): string {
  return store()?.getItem(KEY) || "direct";
}

export function viaShare(): boolean {
  return store()?.getItem(SHARE) === "1";
}

export function markViaShare() {
  try {
    store()?.setItem(SHARE, "1");
  } catch {}
}

export function track(event: FunnelEvent, src = source()) {
  try {
    const body = JSON.stringify({ event, ref: src });
    if (!navigator.sendBeacon?.("/api/event", new Blob([body], { type: "application/json" }))) {
      void fetch("/api/event", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true });
    }
  } catch {}
}
