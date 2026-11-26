import { getStatus } from "@/lib/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const s = await getStatus().catch(() => null);
  // Don't leak counts or the reason publicly — just what the UI needs.
  return Response.json(s ? { mode: s.mode, banner: s.banner } : { mode: "replay", banner: "cooling" }, { headers: { "Cache-Control": "no-store" } });
}
