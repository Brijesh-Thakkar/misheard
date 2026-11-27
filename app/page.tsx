import { headers } from "next/headers";
import { App } from "@/components/App";
import { deviceClass } from "@/lib/funnel";
import { getStatus } from "@/lib/guard";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const h = await headers();
  const inApp = deviceClass(h.get("user-agent")) === "inapp";
  const s = await getStatus().catch(() => null);
  const admin = typeof sp.admin === "string" && sp.admin.length > 0 ? sp.admin : null; // verified server-side on save
  return (
    <App
      initialStatus={s ? { mode: s.mode, banner: s.banner } : { mode: "replay", banner: "cooling" }}
      inApp={inApp}
      record={sp.record === "1"}
      admin={admin}
      autoPreset={typeof sp.preset === "string" ? sp.preset.slice(0, 40) : null}
    />
  );
}
