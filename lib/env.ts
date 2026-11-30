// Server-only configuration. Never import this from a client component.
function num(v: string | undefined, d: number) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : d;
}

export const env = {
  get spekoKey() {
    return process.env.SPEKO_API_KEY ?? "";
  },
  get routerUrl() {
    // Accept "https://router.speko.dev" or ".../v1"; paths below always add /v1 themselves.
    return (process.env.SPEKO_BASE_URL || "https://router.speko.dev").trim().replace(/\/+$/, "").replace(/\/v1$/, "");
  },
  // Balance (/v1/usage) and public benchmarks live on the platform API (verified M0).
  platformUrl: "https://api.speko.dev",
  get maxRunsPerDay() {
    return num(process.env.MAX_RUNS_PER_DAY, 400);
  },
  get runsPerIpPerDay() {
    return num(process.env.RUNS_PER_IP_PER_DAY, 4);
  },
  get demoMode(): "live" | "replay" {
    return (process.env.DEMO_MODE ?? "live").trim().toLowerCase().startsWith("replay") ? "replay" : "live";
  },
  get adminToken() {
    return process.env.ADMIN_TOKEN ?? "";
  },
  get siteUrl() {
    return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
  },
  get lowCreditUsd() {
    return num(process.env.LOW_CREDIT_USD, 10);
  },
};

export const LIMITS = {
  sampleRateHz: 24000,
  maxAudioBytes: 500 * 1024,
  maxAudioSeconds: 6.3, // 6 s ring + a little slack for encoder padding
  minAudioSeconds: 0.6,
  maxReferenceChars: 70,
  maxPinnedLanes: 4,
  laneTimeoutMs: 10_000,
  judgeTimeoutMs: 8_000,
  judgeMaxTokens: 250,
} as const;
