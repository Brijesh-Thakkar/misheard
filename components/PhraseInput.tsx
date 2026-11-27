"use client";

export const TONGUE_TWISTERS = [
  "kachcha papad pakka papad",
  "chandu ke chacha ne chandu ki chachi ko",
  "Thiruvananthapuram to Tiruchirappalli",
  "Vishakhapatnam vada pav at Vile Parle",
];

export function PhraseInput(props: { value: string; onChange: (v: string) => void; disabled?: boolean; shake?: boolean; max: number; compact?: boolean }) {
  return (
    <div className="w-full">
      <div className={`relative ${props.shake ? "shake" : ""}`}>
        <input
          value={props.value}
          onChange={(e) => props.onChange(e.target.value.slice(0, props.max))}
          disabled={props.disabled}
          maxLength={props.max}
          placeholder="your name + college/hometown + one local word"
          aria-label="the phrase you'll say"
          enterKeyHint="done"
          className="w-full rounded-2xl border border-line bg-panel px-4 py-4 pr-14 text-lg outline-none placeholder:text-dim/70 focus:border-white/40 disabled:opacity-50"
        />
        <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-mono text-xs text-dim">
          {props.value.length}/{props.max}
        </span>
      </div>
      <div className={`mt-2 flex-wrap gap-2 ${props.compact ? "hidden" : "flex"}`}>
        {TONGUE_TWISTERS.map((t) => (
          <button
            key={t}
            type="button"
            disabled={props.disabled}
            onClick={() => props.onChange(t)}
            className="rounded-full border border-line px-3 py-1 text-xs text-dim hover:border-white/40 hover:text-white disabled:opacity-40"
          >
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}
