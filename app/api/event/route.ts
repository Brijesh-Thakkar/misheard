import { FUNNEL, deviceClass, track, type FunnelEvent } from "@/lib/funnel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Server-tracked events can't be spoofed from here.
const CLIENT_EVENTS = new Set<FunnelEvent>(FUNNEL.filter((e) => e !== "run_done" && e !== "shared_run_done"));

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { event?: string; ref?: string } | null;
  const event = body?.event as FunnelEvent | undefined;
  if (!event || !CLIENT_EVENTS.has(event)) return new Response(null, { status: 204 });
  await track(event, body?.ref ?? "direct", deviceClass(req.headers.get("user-agent")));
  return new Response(null, { status: 204 });
}
