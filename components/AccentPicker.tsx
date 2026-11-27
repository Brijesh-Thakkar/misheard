"use client";
import { ACCENTS, STATES } from "@/lib/accents";

export function AccentPicker(props: {
  accent: string;
  onAccent: (id: string) => void;
  state: string;
  onState: (s: string) => void;
  disabled?: boolean;
  hideState?: boolean;
}) {
  return (
    <div className="w-full">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="accent">
        {ACCENTS.map((a) => {
          const on = a.id === props.accent;
          return (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={on}
              title={`${a.hint} · ${a.tag}`}
              disabled={props.disabled}
              onClick={() => props.onAccent(a.id)}
              className={`rounded-full px-4 py-2 text-sm transition ${
                on ? "bg-white font-semibold text-ink" : "border border-line text-white/80 hover:border-white/40"
              } disabled:opacity-40`}
            >
              {a.label}
            </button>
          );
        })}
      </div>
      <label className={`mt-3 items-center gap-2 text-xs text-dim ${props.hideState ? "hidden" : "flex"}`}>
        <span className="whitespace-nowrap">your state <span className="text-dim/60">(optional)</span></span>
        <select
          value={props.state}
          disabled={props.disabled}
          onChange={(e) => props.onState(e.target.value)}
          className="ml-auto rounded-lg border border-line bg-panel px-2 py-1 text-xs text-white outline-none"
        >
          <option value="">—</option>
          {STATES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
