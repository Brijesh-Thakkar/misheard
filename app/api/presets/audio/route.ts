import { presetAudio } from "@/lib/presets";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const slot = new URL(req.url).searchParams.get("slot") ?? "";
  if (!/^[a-z0-9-]{1,40}$/.test(slot)) return new Response(null, { status: 404 });
  const wav = await presetAudio(slot);
  if (!wav) return new Response(null, { status: 404 });
  return new Response(wav as BodyInit, { headers: { "Content-Type": "audio/wav", "Cache-Control": "public, max-age=300" } });
}
