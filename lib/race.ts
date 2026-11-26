// Fires 4 pinned lanes + 1 Speko auto lane in parallel, streams each as it lands,
// then judges once. Pure orchestration — honest results only, nothing reordered or edited.
import { LIMITS } from "./env";
import { judge } from "./judge";
import { lanesFor } from "./lanes";
import { scoreTranscript } from "./score";
import { transcribe, type Routing } from "./speko";
import type { BoardMeta, FinalLane, LaneMeta, LaneResult, RunEvent, RunRecord, SpekoPick } from "./types";

export async function runRace(opts: {
  wav: Uint8Array;
  tag: string;
  accent: string;
  state: string | null;
  reference: string;
  emit: (e: RunEvent) => void;
  signal?: AbortSignal;
}): Promise<RunRecord> {
  const spec = lanesFor(opts.tag);
  if (!spec) throw new Error(`no lanes configured for ${opts.tag}`);

  const board: BoardMeta = { tag: opts.tag, ...spec.board };
  const metas: LaneMeta[] = [
    ...spec.lanes.slice(0, LIMITS.maxPinnedLanes).map((l, i) => ({
      id: `L${i + 1}`,
      kind: "pinned" as const,
      provider: l.provider,
      model: l.model,
      benchRank: l.benchRank,
      benchAxis: l.benchAxis,
      benchMetric: l.benchMetric,
    })),
    { id: "AUTO", kind: "auto", provider: null, model: null, benchRank: null, benchAxis: null, benchMetric: null },
  ];
  opts.emit({ type: "start", tag: opts.tag, board, lanes: metas });

  let spekoPick: SpekoPick = null;
  const results = await Promise.all(
    metas.map(async (m): Promise<LaneResult> => {
      const routing: Routing =
        m.kind === "auto" ? { mode: "auto", objective: "quality" } : { mode: "explicit", provider: m.provider!, model: m.model! };
      const r = await transcribe({ wav: opts.wav, language: opts.tag, routing, timeoutMs: LIMITS.laneTimeoutMs, signal: opts.signal });
      let lane: LaneResult;
      if (r.ok) {
        const s = scoreTranscript(opts.reference, r.text);
        lane = {
          id: m.id,
          // Pinned lanes report what actually served them (explicit mode never substitutes).
          provider: r.route?.provider ?? m.provider,
          model: r.route?.model ?? m.model,
          ms: r.ms,
          status: "ok",
          transcript: r.text,
          rawAccuracy: s.accuracy,
          alignment: s.alignment,
        };
      } else {
        lane = {
          id: m.id,
          provider: m.provider,
          model: m.model,
          ms: r.ms,
          status: "dnf",
          transcript: "",
          rawAccuracy: null,
          alignment: [],
          error: r.timedOut ? "timeout" : r.code,
        };
      }
      opts.emit({ type: "lane", ...lane });
      if (m.kind === "auto" && r.ok && r.route) {
        const match = metas.find((x) => x.kind === "pinned" && x.provider === r.route!.provider && x.model === r.route!.model);
        spekoPick = { provider: r.route.provider, model: r.route.model, ms: r.ms, matchesLane: match?.id ?? null };
        opts.emit({ type: "speko_pick", ...spekoPick });
      }
      return lane;
    }),
  );

  const finished = results.filter((r) => r.status === "ok");
  const j = await judge(
    opts.reference,
    finished.map((r) => ({ id: r.id, transcript: r.transcript })),
  );
  opts.emit({ type: "judged", lanes: j.lanes, funniest: j.funniest, judgedBy: j.judgedBy });

  const lanes = metas.map((m) => {
    const r = results.find((x) => x.id === m.id)!;
    const jl = j.lanes.find((x) => x.id === m.id);
    const fin: FinalLane = {
      ...r,
      accuracy: jl ? jl.accuracy : null,
      accuracySource: jl ? jl.source : null,
      wrongWords: jl?.wrongWords ?? [],
    };
    return { ...m, ...fin };
  });

  const scored = lanes.filter((l) => l.accuracy != null);
  // Best = highest accuracy, ties → faster. Worst = lowest accuracy, ties → slower.
  const best = [...scored].sort((a, b) => b.accuracy! - a.accuracy! || a.ms - b.ms)[0];
  const worst = [...scored].sort((a, b) => a.accuracy! - b.accuracy! || b.ms - a.ms)[0];
  const verdict: RunRecord["verdict"] = scored.length === 0 ? "failed" : scored.every((l) => l.accuracy! < 15) ? "mismatch" : "ok";

  const record: RunRecord = {
    createdAt: Date.now(),
    reference: opts.reference,
    accent: opts.accent,
    tag: opts.tag,
    state: opts.state,
    board,
    lanes,
    spekoPick,
    funniest: verdict === "ok" ? j.funniest : null,
    judgedBy: j.judgedBy,
    verdict,
    bestId: best?.id ?? null,
    worstId: worst && worst.id !== best?.id ? worst.id : null,
  };
  opts.emit({ type: "result", record });
  return record;
}
