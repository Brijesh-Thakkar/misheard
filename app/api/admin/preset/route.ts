import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { PRESET_SLOTS, savePreset } from "@/lib/presets";
import { getRun } from "@/lib/store";
import { validateAudio } from "@/lib/validate";

export const runtime = "nodejs";

function authed(token: string | null): boolean {
  const want = env.adminToken;
  if (!want || !token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Admin-only: save one of your own runs (record + your audio) as a preset slot. */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form || !authed(form.get("token") as string | null)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const slot = PRESET_SLOTS.find((p) => p.slot === form.get("slot"));
  const run = await getRun(String(form.get("id") ?? ""));
  const file = form.get("audio");
  if (!slot || !run || !(file instanceof Blob)) return Response.json({ ok: false, error: "missing slot, run or audio" }, { status: 400 });
  const wav = new Uint8Array(await file.arrayBuffer());
  if (!validateAudio(wav).ok) return Response.json({ ok: false, error: "bad audio" }, { status: 400 });
  const label = String(form.get("label") || slot.label).slice(0, 40);
  await savePreset(slot.slot, label, run, wav);
  return Response.json({ ok: true, slot: slot.slot });
}
