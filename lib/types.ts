// Shared between server (SSE producer) and client (race UI). No server imports here.
import type { AlignItem } from "./score";

export type LaneKind = "pinned" | "auto";

export type LaneMeta = {
  id: string; // "L1".."L4" pinned, "AUTO" for Speko auto
  kind: LaneKind;
  provider: string | null; // null for auto until the route is known
  model: string | null;
  benchRank: number | null;
  benchAxis: string | null;
  benchMetric: number | null;
};

export type BoardMeta = { tag: string; path: string; rankedBy: string; carriedFrom: string | null; size: number };

export type LaneResult = {
  id: string;
  provider: string | null;
  model: string | null;
  ms: number;
  status: "ok" | "dnf";
  transcript: string;
  rawAccuracy: number | null;
  alignment: AlignItem[];
  error?: string;
  failover?: boolean; // only set if Speko ever reports it; the Router doesn't today
};

export type FinalLane = LaneResult & {
  accuracy: number | null; // judge's number, or raw when judge failed
  accuracySource: "judge" | "raw" | null;
  wrongWords: string[];
};

export type Funniest = { id: string; said: string; heard: string; source: "judge" | "raw" } | null;

export type SpekoPick = { provider: string; model: string; ms: number; matchesLane: string | null } | null;

export type RunRecord = {
  id?: string;
  createdAt: number;
  reference: string;
  accent: string;
  tag: string;
  state: string | null;
  board: BoardMeta;
  lanes: (LaneMeta & FinalLane)[];
  spekoPick: SpekoPick; // null when the auto call failed or didn't report a route
  funniest: Funniest;
  judgedBy: string | null;
  // mismatch: every lane < 15% → "did you say the phrase you typed?"; failed: no lane finished
  verdict: "ok" | "mismatch" | "failed";
  bestId: string | null;
  worstId: string | null;
  preset?: string;
};

export type RunEvent =
  | { type: "start"; tag: string; board: BoardMeta; lanes: LaneMeta[] }
  | ({ type: "lane" } & LaneResult)
  | { type: "speko_pick"; provider: string; model: string; ms: number; matchesLane: string | null }
  | { type: "judged"; lanes: { id: string; accuracy: number; source: "judge" | "raw"; wrongWords: string[] }[]; funniest: Funniest; judgedBy: string | null }
  | { type: "result"; record: RunRecord }
  | { type: "saved"; id: string }
  | { type: "mode"; mode: "replay"; reason: string }
  | { type: "rejected"; code: "moderation" | "silence" | "bad_audio" | "too_long" | "too_short" | "bad_input"; message: string }
  | { type: "done" };
