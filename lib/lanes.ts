import data from "./lanes.generated.json";

export type LaneSpec = {
  provider: string;
  model: string;
  benchRank: number;
  benchMetric: number | null;
  benchAxis: string;
  measured: string | null;
};

export type Board = { path: string; rankedBy: string; carriedFrom: string | null; size: number };

type Generated = { generatedAt: string; sampleRateHz: number; tags: Record<string, { board: Board; lanes: LaneSpec[] }> };

const D = data as Generated;

export const LANES_GENERATED_AT = D.generatedAt;

export function lanesFor(tag: string): { board: Board; lanes: LaneSpec[] } | null {
  return D.tags[tag] ?? null;
}

/** Display name like "deepgram nova-3". */
export function laneName(provider: string, model: string): string {
  return `${provider} ${model}`;
}
