import { runRace } from "@/lib/race";
import type { RunEvent } from "@/lib/types";
import { validateRunInput } from "@/lib/validate";
import { checkRunAllowed, cleanSource, recordRun } from "@/lib/guard";
import { saveRun } from "@/lib/store";
import { LIMITS } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

function sse(events: (emit: (e: RunEvent) => void) => Promise<void>): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const emit = (e: RunEvent) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`));
        } catch {
          closed = true;
        }
      };
      try {
        await events(emit);
      } catch (err) {
        console.error("run failed", err);
        emit({ type: "mode", mode: "replay", reason: "something broke on our side — here are the preset runs." });
      } finally {
        emit({ type: "done" });
        closed = true;
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" },
  });
}

export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return sse(async (emit) => emit({ type: "rejected", code: "bad_input", message: "that upload didn't come through. try again." }));
  }
  const file = form.get("audio");
  const audio = file instanceof Blob && file.size <= LIMITS.maxAudioBytes + 1024 ? new Uint8Array(await file.arrayBuffer()) : new Uint8Array();

  return sse(async (emit) => {
    const v = validateRunInput({ audio, reference: form.get("reference"), accent: form.get("accent"), state: form.get("state") });
    if (!v.ok) return emit(v.rej);

    const gate = await checkRunAllowed(req);
    if (!gate.ok) return emit({ type: "mode", mode: "replay", reason: gate.reason });

    const source = cleanSource(form.get("ref"));
    const viaShare = form.get("via_share") === "1";
    const record = await runRace({ ...v.input, emit, signal: req.signal });
    await recordRun(req, record, v.input.durationSec, source, viaShare);
    const id = await saveRun(record);
    if (id) emit({ type: "saved", id });
  });
}
