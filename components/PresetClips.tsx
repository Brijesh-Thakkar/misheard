"use client";
import type { Preset } from "@/lib/presets";

export function PresetClips(props: { presets: Preset[]; onPlay: (p: Preset) => void; disabled?: boolean; highlight?: boolean; lead?: boolean }) {
  if (!props.presets.length) {
    return <p className="text-center text-xs text-dim">preset runs are coming soon.</p>;
  }
  return (
    <div className={`w-full rounded-2xl p-1 transition ${props.highlight ? "ring-2 ring-auto/60" : ""}`}>
      <div className="mb-2 text-center text-xs uppercase tracking-[0.2em] text-dim">{props.lead ? "" : "or "}watch a saved run · free</div>
      <div className="flex flex-wrap justify-center gap-2">
        {props.presets.map((p) => (
          <button
            key={p.slot}
            type="button"
            disabled={props.disabled}
            onClick={() => props.onPlay(p)}
            className="rounded-2xl border border-line bg-panel px-4 py-3 text-left hover:border-white/40 disabled:opacity-40"
          >
            <div className="text-sm font-semibold">▶ {p.label}</div>
            <div className="mt-0.5 max-w-[16rem] truncate text-xs text-dim">&ldquo;{p.record.reference}&rdquo;</div>
          </button>
        ))}
      </div>
    </div>
  );
}
