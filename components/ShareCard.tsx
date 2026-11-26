"use client";
import { useState } from "react";
import { laneColor } from "@/lib/client/colors";
import { track } from "@/lib/client/track";
import type { RunRecord } from "@/lib/types";

export function shareText(r: RunRecord): string {
  const f = r.funniest;
  return f
    ? `ai heard "${f.said}" as "${f.heard}" 💀 test how badly it mishears you:`.toLowerCase()
    : `5 ais raced to hear my name. test how badly it mishears you:`;
}

export function MiniLaneChart({ record }: { record: RunRecord }) {
  return (
    <div className="space-y-1.5">
      {record.lanes.map((l) => (
        <div key={l.id} className="flex items-center gap-2 text-xs">
          <span className="w-36 shrink-0 truncate text-dim">
            {l.kind === "auto" ? "⚡ " : ""}
            {l.provider ?? "speko auto"} {l.model ?? ""}
          </span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/5">
            <div className="h-full rounded-full" style={{ width: `${l.accuracy ?? 0}%`, background: laneColor(l.id) }} />
          </div>
          <span className="w-10 text-right font-mono">{l.status === "dnf" ? "DNF" : l.accuracy == null ? "—" : `${l.accuracy}%`}</span>
        </div>
      ))}
    </div>
  );
}

export function ShareCard(props: { record: RunRecord; id: string | null; isReplay: boolean; admin: string | null; lastWav: Uint8Array | null }) {
  const [copied, setCopied] = useState(false);
  const r = props.record;
  if (r.verdict !== "ok") return null;

  const url = (ref: string) => (props.id ? `${window.location.origin}/r/${props.id}?ref=${ref}` : "");
  const open = (u: string) => window.open(u, "_blank", "noopener,noreferrer");

  return (
    <div className="space-y-3 rounded-2xl border border-line bg-panel p-4">
      <MiniLaneChart record={r} />
      {props.isReplay ? (
        <p className="text-center text-xs text-dim">this is a saved run — record your own to get a share card.</p>
      ) : !props.id ? (
        <p className="text-center text-xs text-dim">saving your result…</p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          <button
            className="rounded-xl bg-white px-3 py-3 text-sm font-bold text-ink"
            onClick={() => {
              track("share_clicked");
              open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText(r))}&url=${encodeURIComponent(url("x"))}`);
            }}
          >
            post to X
          </button>
          <button
            className="rounded-xl bg-[#0a66c2] px-3 py-3 text-sm font-bold text-white"
            onClick={() => {
              track("share_clicked");
              open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url("linkedin"))}`);
            }}
          >
            LinkedIn
          </button>
          <button
            className="rounded-xl border border-line px-3 py-3 text-sm font-bold"
            onClick={async () => {
              track("share_clicked");
              try {
                await navigator.clipboard.writeText(url("copy"));
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {
                window.prompt("copy this link", url("copy"));
              }
            }}
          >
            {copied ? "copied ✓" : "copy link"}
          </button>
        </div>
      )}
      {props.admin && props.id && props.lastWav && <AdminSavePreset token={props.admin} id={props.id} wav={props.lastWav} />}
    </div>
  );
}

function AdminSavePreset(props: { token: string; id: string; wav: Uint8Array }) {
  const [slot, setSlot] = useState("delhi-hinglish");
  const [label, setLabel] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs">
      <span className="text-auto">admin</span>
      <select value={slot} onChange={(e) => setSlot(e.target.value)} className="rounded border border-line bg-ink px-2 py-1">
        <option value="delhi-hinglish">Delhi Hinglish</option>
        <option value="chennai-tanglish">Chennai Tanglish</option>
        <option value="mumbai-fast">Mumbai fast English</option>
      </select>
      <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="label (optional)" className="w-32 rounded border border-line bg-ink px-2 py-1" />
      <button
        className="rounded bg-auto px-2 py-1 font-bold text-ink"
        onClick={async () => {
          const fd = new FormData();
          fd.append("token", props.token);
          fd.append("id", props.id);
          fd.append("slot", slot);
          if (label) fd.append("label", label);
          fd.append("audio", new Blob([props.wav as BlobPart], { type: "audio/wav" }));
          const res = await fetch("/api/admin/preset", { method: "POST", body: fd }).then((r) => r.json()).catch(() => ({ ok: false }));
          setMsg(res.ok ? `saved as ${slot} ✓` : `failed: ${res.error ?? "error"}`);
        }}
      >
        save this run as preset
      </button>
      {msg && <span className="text-dim">{msg}</span>}
    </div>
  );
}
