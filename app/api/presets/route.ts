import { listPresets } from "@/lib/presets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const presets = await listPresets();
  return Response.json(presets, { headers: { "Cache-Control": "public, max-age=30" } });
}
