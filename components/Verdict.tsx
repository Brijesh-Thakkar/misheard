"use client";
import { motion } from "framer-motion";
import { laneColor } from "@/lib/client/colors";
import type { RunRecord } from "@/lib/types";

type L = RunRecord["lanes"][number];
const nm = (l: L | undefined) => (l ? `${l.provider ?? "speko auto"} ${l.model ?? ""}`.trim() : "—");

export function Verdict({ record, compact = false }: { record: RunRecord; compact?: boolean }) {
  const lane = (id: string | null) => record.lanes.find((l) => l.id === id);
  const best = lane(record.bestId);
  const worst = lane(record.worstId);
  const auto = record.lanes.find((l) => l.kind === "auto");
  const f = record.funniest;
  const tied = best && worst && best.accuracy === worst.accuracy;

  if (record.verdict === "failed") {
    return (
      <div className="rounded-2xl border border-line bg-panel p-5 text-center">
        <div className="text-2xl font-bold">the AIs didn&apos;t answer this time 😶</div>
        <p className="mt-2 text-dim">no lane finished. try again in a bit, or watch a preset run below.</p>
      </div>
    );
  }
  if (record.verdict === "mismatch") {
    return (
      <div className="rounded-2xl border border-line bg-panel p-5 text-center">
        <div className="text-3xl font-bold">did you say the phrase you typed? 🤔</div>
        <p className="mt-2 text-dim">every AI scored under 15% — that usually means the words didn&apos;t match what you typed.</p>
      </div>
    );
  }

  // Honest comparison between Speko's pick and the best lane on this clip.
  let pickLine: string | null = null;
  if (record.spekoPick && auto?.accuracy != null && best?.accuracy != null) {
    pickLine =
      auto.accuracy >= best.accuracy
        ? `speko's pick tied the best lane at ${auto.accuracy}%`
        : `speko's pick scored ${auto.accuracy}% — the best lane on this clip got ${best.accuracy}%`;
  }

  return (
    <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="space-y-3">
      <div className={`rounded-3xl border border-line bg-panel px-4 text-center ${compact ? "py-4" : "py-6"}`}>
        {f ? (
          <>
            <div className="text-xs uppercase tracking-[0.2em] text-dim">funniest mishearing · {nm(lane(f.id))}</div>
            <div className="mt-3 break-words text-[clamp(1.75rem,8vw,3.5rem)] font-bold leading-[1.05]">
              <span className="text-good">&ldquo;{f.said}&rdquo;</span>
              <span className="mx-2 text-dim">→</span>
              <span className="text-bad">&ldquo;{f.heard}&rdquo;</span>
            </div>
            {f.source === "raw" && <div className="mt-2 text-[0.625rem] text-dim">picked from raw alignment (judge unavailable)</div>}
          </>
        ) : (
          <div className="text-[clamp(1.5rem,6vw,2.5rem)] font-bold">nobody misheard you. respect. 🫡</div>
        )}
      </div>

      <div className={`grid gap-2 ${compact ? "grid-cols-3" : "grid-cols-1 sm:grid-cols-3"}`}>
        <Stat label={tied ? "👑 best (all tied)" : "👑 best"} name={nm(best)} value={best?.accuracy} ms={best?.ms} color={best ? laneColor(best.id) : undefined} />
        <Stat label={tied ? "💀 slowest" : "💀 worst"} name={worst ? nm(worst) : "—"} value={worst?.accuracy} ms={worst?.ms} color={worst ? laneColor(worst.id) : undefined} />
        <Stat
          label={record.spekoPick ? "⚡ speko's pick" : "⚡ speko auto"}
          name={record.spekoPick ? `${record.spekoPick.provider} ${record.spekoPick.model}` : auto?.status === "dnf" ? "DNF" : "—"}
          value={auto?.accuracy}
          ms={auto?.status === "ok" ? auto.ms : undefined}
          color={laneColor("AUTO")}
        />
      </div>
      {pickLine && <p className="text-center text-xs text-dim">{pickLine}</p>}
    </motion.div>
  );
}

function Stat(props: { label: string; name: string; value?: number | null; ms?: number | null; color?: string; compact?: boolean }) {
  return (
    <div className="rounded-2xl border border-line bg-panel p-3">
      <div className="text-xs text-dim">{props.label}</div>
      <div className="mt-1 truncate text-sm font-semibold" style={{ color: props.color }}>
        {props.name}
      </div>
      <div className="mt-1 font-mono text-xl font-bold">
        {props.value == null ? "—" : `${props.value}%`}
        <span className="ml-2 text-xs font-normal text-dim">{props.ms == null ? "" : `${props.ms} ms`}</span>
      </div>
    </div>
  );
}
