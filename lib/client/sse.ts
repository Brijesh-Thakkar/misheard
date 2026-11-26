"use client";
import type { RunEvent } from "../types";

/** POST a form and read the text/event-stream response, calling onEvent per event. */
export async function postSse(url: string, body: FormData, onEvent: (e: RunEvent) => void, signal?: AbortSignal): Promise<void> {
  const res = await fetch(url, { method: "POST", body, signal });
  if (!res.ok || !res.body) throw new Error(`run failed: ${res.status}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const data = block
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trimStart())
        .join("\n");
      if (data) {
        try {
          onEvent(JSON.parse(data) as RunEvent);
        } catch {}
      }
    }
  }
}
