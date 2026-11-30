"use client";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { laneColor } from "@/lib/client/colors";
import type { LaneView } from "@/lib/client/race-state";
import { normalize } from "@/lib/score";
import type { SpekoPick } from "@/lib/types";

function useCountUp(target: number | null, ms = 700) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (target == null) return;
    const from = 0;
    const t0 = performance.now();
    let raf = 0;
    const tick = () => {
      const p = Math.min(1, (performance.now() - t0) / ms);
      setV(Math.round(from + (target - from) * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

const LATIN = /^[\p{Script=Latin}\p{N}\p{P}\p{Z}\p{S}]*$/u;

type Tok = { text: string; state: "good" | "bad" | "neutral" };

/** Colour each displayed word. After the judge: its wrongWords. Before: the raw alignment (Latin script only). */
function tokens(l: LaneView): Tok[] {
  const words = l.transcript.split(/\s+/).filter(Boolean);
  if (l.accuracySource === "judge") {
    const wrong = new Set(l.wrongWords.flatMap((w) => normalize(w)));
    return words.map((w) => {
      const n = normalize(w);
      return { text: w, state: n.length && n.some((x) => wrong.has(x)) ? "bad" : "good" };
    });
  }
  if (!LATIN.test(l.transcript)) return words.map((w) => ({ text: w, state: "neutral" }));
  const hyp = l.alignment.filter((a) => a.hyp !== undefined);
  let k = 0;
  return words.map((w) => {
    const n = normalize(w).length;
    const slice = hyp.slice(k, k + n);
    k += n;
    return { text: w, state: n === 0 ? "neutral" : slice.every((a) => a.op === "ok") ? "good" : "bad" };
  });
}

export function Lane(props: { lane: LaneView; pick: SpekoPick; best?: boolean; worst?: boolean; boardLang: string | null; idx: number; compact?: boolean }) {
  const l = props.lane;
  const color = laneColor(l.id);
  const isAuto = l.kind === "auto";
  const pickHere = !isAuto && props.pick?.matchesLane === l.id;
  const acc = l.accuracy ?? l.rawAccuracy;
  const shown = useCountUp(acc);
  const name = isAuto ? (props.pick ? `${props.pick.provider} ${props.pick.model}` : l.status === "ok" && l.provider ? `${l.provider} ${l.model}` : "speko auto") : `${l.provider} ${l.model}`;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: props.idx * 0.05 }}
      className={`relative overflow-hidden rounded-2xl border bg-panel ${props.compact ? "px-3 py-2" : "p-3"}`}
      style={{ borderColor: props.best ? "#00f5a0" : isAuto ? `${color}88` : "#26262c" }}
    >
      <div className="absolute inset-y-0 left-0 w-1" style={{ background: color }} />
      <div className="flex items-start gap-2 pl-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {isAuto && (
              <span className="rounded px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wider text-ink" style={{ background: color }}>
                {props.pick ? "SPEKO PICK" : "SPEKO AUTO"}
              </span>
            )}
            <span className="truncate text-sm font-semibold" style={{ color }}>
              {name}
            </span>
            {props.compact && !isAuto && l.benchRank != null && (
              <span className="rounded border border-line px-1 font-mono text-[0.625rem] text-dim" title={`Speko benchmark rank on the ${props.boardLang ?? ""} board`}>
                #{l.benchRank} {props.boardLang}
              </span>
            )}
            {props.compact && pickHere && <span className="text-[0.625rem] text-auto">★ pick</span>}
            {props.best && <span title="best lane">👑</span>}
            {props.worst && <span title="worst lane">💀</span>}
          </div>
          <div className={`mt-0.5 flex-wrap gap-1.5 text-[0.625rem] text-dim ${props.compact ? "hidden" : "flex"}`}>
            {!isAuto && l.benchRank != null && (
              <span className="rounded border border-line px-1.5 py-0.5 font-mono" title={`Speko benchmark rank on the ${props.boardLang ?? ""} board (${l.benchAxis}${l.benchMetric != null ? ` ${l.benchMetric}%` : ""})`}>
                #{l.benchRank} speko {props.boardLang} board
              </span>
            )}
            {isAuto && <span className="rounded border border-line px-1.5 py-0.5">routed by speko · objective: quality</span>}
            {pickHere && <span className="rounded border px-1.5 py-0.5" style={{ borderColor: "#ff8a00", color: "#ff8a00" }}>speko&apos;s pick</span>}
            {l.failover && <span className="rounded border border-line px-1.5 py-0.5">failover</span>}
          </div>
        </div>
        <div className="shrink-0 text-right font-mono">
          {l.status === "running" ? (
            <span className="text-xs text-dim">listening…</span>
          ) : l.status === "dnf" ? (
            <span className="text-sm font-bold text-bad" title={l.error}>
              DNF
            </span>
          ) : (
            <>
              <div className={`font-bold leading-none ${props.compact ? "text-xl" : "text-2xl"}`} style={{ color: acc != null && acc >= 80 ? "#00f5a0" : acc != null && acc < 50 ? "#ff3b5c" : "#fff" }}>
                {acc == null ? "—" : `${shown}%`}
              </div>
              <div className={`text-[0.625rem] text-dim ${props.compact ? "mt-0.5" : "mt-1"}`}>
                {l.ms != null ? `${l.ms} ms` : "—"}
                {l.accuracySource !== "judge" && acc != null ? " · raw" : ""}
              </div>
            </>
          )}
        </div>
      </div>
      <div className={`pl-2 leading-snug ${props.compact ? "mt-1 line-clamp-2 text-base" : "mt-2 min-h-[1.75rem] text-lg"}`}>
        {l.status === "running" && <span className="inline-block h-4 w-24 animate-pulse rounded bg-white/10 align-middle" />}
        {l.status === "dnf" && <span className="text-sm text-dim">{l.error === "timeout" ? "didn't finish in 10 s" : "provider error — didn't finish"}</span>}
        {l.status === "ok" && l.transcript.trim() === "" && <span className="text-sm text-dim">(heard nothing)</span>}
        {l.status === "ok" &&
          tokens(l).map((t, i) => (
            <motion.span
              key={`${i}-${t.text}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: i * 0.06 }}
              className={`mr-1.5 inline-block ${t.state === "bad" ? "strike-bad" : t.state === "good" ? "text-good" : "text-white"}`}
            >
              {t.text}
            </motion.span>
          ))}
      </div>
    </motion.div>
  );
}
