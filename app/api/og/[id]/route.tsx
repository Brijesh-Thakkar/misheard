import { ImageResponse } from "next/og";
import { getRun } from "@/lib/store";

export const runtime = "nodejs";

const COLORS: Record<string, string> = { L1: "#00e5ff", L2: "#ff4fd8", L3: "#ffe600", L4: "#9d7bff", AUTO: "#ff8a00" };

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await getRun(id);
  const f = r?.funniest;
  // Honest headline: the funniest mishearing, or (if nothing was misheard) the phrase itself.
  const said = f?.said ?? r?.reference ?? "your name";
  const heard = f?.heard ?? null;
  const tagline = f ? "ai heard" : r ? "every AI heard it right 🫡" : "misheard";
  const size = Math.max(44, Math.min(104, Math.floor(2600 / Math.max(said.length + (heard?.length ?? 0), 12))));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#0A0A0B", color: "#fff", padding: 56, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", fontSize: 26, color: "#8a8a96", letterSpacing: 4, textTransform: "uppercase" }}>
          {tagline}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", fontSize: size, fontWeight: 800, lineHeight: 1.1, marginTop: 18, flex: 1 }}>
          <span style={{ color: "#00F5A0" }}>&ldquo;{said}&rdquo;</span>
          {heard != null && <span style={{ color: "#8a8a96", margin: "0 24px" }}>→</span>}
          {heard != null && <span style={{ color: "#FF3B5C" }}>&ldquo;{heard}&rdquo;</span>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {(r?.lanes ?? []).map((l) => (
            <div key={l.id} style={{ display: "flex", alignItems: "center", fontSize: 20 }}>
              <div style={{ display: "flex", width: 440, color: "#8a8a96", overflow: "hidden", whiteSpace: "nowrap" }}>
                {l.kind === "auto" ? "⚡ " : ""}
                {(l.provider ?? "speko auto") + " " + (l.model ?? "")}
              </div>
              <div style={{ display: "flex", flex: 1, height: 12, background: "#1d1d22", borderRadius: 6 }}>
                <div style={{ display: "flex", width: `${l.accuracy ?? 0}%`, height: 12, borderRadius: 6, background: COLORS[l.id] ?? "#fff" }} />
              </div>
              <div style={{ display: "flex", width: 90, justifyContent: "flex-end" }}>{l.status === "dnf" ? "DNF" : l.accuracy == null ? "—" : `${l.accuracy}%`}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 22, fontSize: 22, color: "#8a8a96" }}>
          <span>how badly does AI mishear you?</span>
          <span>routed by speko</span>
        </div>
      </div>
    ),
    { width: 1200, height: 630, headers: { "Cache-Control": "public, max-age=86400, immutable" } },
  );
}
