"use client";
import type { AlignItem } from "../score";
import type { BoardMeta, Funniest, LaneMeta, RunEvent, RunRecord, SpekoPick } from "../types";

export type LaneView = LaneMeta & {
  status: "running" | "ok" | "dnf";
  ms: number | null;
  transcript: string;
  rawAccuracy: number | null;
  alignment: AlignItem[];
  accuracy: number | null;
  accuracySource: "judge" | "raw" | null;
  wrongWords: string[];
  error?: string;
  failover?: boolean;
};

export type RaceState = {
  board: BoardMeta | null;
  lanes: LaneView[];
  spekoPick: SpekoPick;
  judged: boolean;
  funniest: Funniest;
  judgedBy: string | null;
  record: RunRecord | null;
  savedId: string | null;
};

export const emptyRace: RaceState = { board: null, lanes: [], spekoPick: null, judged: false, funniest: null, judgedBy: null, record: null, savedId: null };

export function raceReducer(s: RaceState, e: RunEvent): RaceState {
  switch (e.type) {
    case "start":
      return {
        ...emptyRace,
        board: e.board,
        lanes: e.lanes.map((l) => ({ ...l, status: "running", ms: null, transcript: "", rawAccuracy: null, alignment: [], accuracy: null, accuracySource: null, wrongWords: [] })),
      };
    case "lane":
      return {
        ...s,
        lanes: s.lanes.map((l) =>
          l.id === e.id
            ? { ...l, provider: e.provider ?? l.provider, model: e.model ?? l.model, status: e.status, ms: e.ms, transcript: e.transcript, rawAccuracy: e.rawAccuracy, alignment: e.alignment, error: e.error }
            : l,
        ),
      };
    case "speko_pick":
      return { ...s, spekoPick: { provider: e.provider, model: e.model, ms: e.ms, matchesLane: e.matchesLane } };
    case "judged":
      return {
        ...s,
        judged: true,
        funniest: e.funniest,
        judgedBy: e.judgedBy,
        lanes: s.lanes.map((l) => {
          const j = e.lanes.find((x) => x.id === l.id);
          return j ? { ...l, accuracy: j.accuracy, accuracySource: j.source, wrongWords: j.wrongWords } : l;
        }),
      };
    case "result":
      return { ...s, record: e.record, funniest: e.record.funniest };
    case "saved":
      return { ...s, savedId: e.id };
    default:
      return s;
  }
}

/** Rebuild the event stream of a saved run so a replay shows the real timings. */
export function eventsFromRecord(r: RunRecord): { at: number; e: RunEvent }[] {
  const out: { at: number; e: RunEvent }[] = [];
  const metas: LaneMeta[] = r.lanes.map((l) => ({
    id: l.id,
    kind: l.kind,
    provider: l.kind === "auto" ? null : l.provider,
    model: l.kind === "auto" ? null : l.model,
    benchRank: l.benchRank,
    benchAxis: l.benchAxis,
    benchMetric: l.benchMetric,
  }));
  out.push({ at: 0, e: { type: "start", tag: r.tag, board: r.board, lanes: metas } });
  let last = 0;
  for (const l of [...r.lanes].sort((a, b) => a.ms - b.ms)) {
    out.push({
      at: l.ms,
      e: { type: "lane", id: l.id, provider: l.provider, model: l.model, ms: l.ms, status: l.status, transcript: l.transcript, rawAccuracy: l.rawAccuracy, alignment: l.alignment, error: l.error },
    });
    if (l.kind === "auto" && r.spekoPick) out.push({ at: l.ms, e: { type: "speko_pick", ...r.spekoPick } });
    last = Math.max(last, l.ms);
  }
  out.push({
    at: last + 900,
    e: {
      type: "judged",
      lanes: r.lanes.filter((l) => l.accuracy != null).map((l) => ({ id: l.id, accuracy: l.accuracy!, source: l.accuracySource ?? "raw", wrongWords: l.wrongWords })),
      funniest: r.funniest,
      judgedBy: r.judgedBy,
    },
  });
  out.push({ at: last + 1000, e: { type: "result", record: r } });
  if (r.id) out.push({ at: last + 1000, e: { type: "saved", id: r.id } });
  return out;
}
