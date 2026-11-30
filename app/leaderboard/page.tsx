import type { Metadata } from "next";
import { accentById } from "@/lib/accents";
import { getLeaderboard } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "which Indian accent breaks AI the most? — misheard" };

const MIN_N = 3; // don't rank on tiny samples

function Bar({ label, avg, n, sub }: { label: string; avg: number; n: number; sub?: string }) {
  return (
    <div className="rounded-xl border border-line bg-panel p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate font-semibold">{label}</span>
        <span className="font-mono text-lg font-bold">{Math.round(avg)}%</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/5">
        <div className="h-full rounded-full" style={{ width: `${avg}%`, background: avg >= 80 ? "#00f5a0" : avg >= 50 ? "#ffe600" : "#ff3b5c" }} />
      </div>
      <div className="mt-1 text-[0.625rem] text-dim">
        {n} run{n === 1 ? "" : "s"}
        {sub ? ` · ${sub}` : ""}
      </div>
    </div>
  );
}

export default async function Leaderboard() {
  const lb = await getLeaderboard().catch(() => null);
  const accents = (lb?.accents ?? []).filter((a) => a.n >= 1);
  const states = (lb?.states ?? []).filter((s) => s.n >= MIN_N);
  const models = (lb?.models ?? []).filter((m) => m.n >= MIN_N);
  const pick = lb?.pick ?? [];
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-8 px-4 pb-16 pt-8">
      <header className="text-center">
        <a href="/" className="text-xs text-dim hover:underline">← try yours</a>
        <h1 className="mt-3 text-[clamp(2rem,8vw,3rem)] font-bold leading-[1]">which Indian accent breaks AI the most?</h1>
        <p className="mt-3 text-sm text-dim">average accuracy across all 5 lanes, from real runs. aggregates only — no names, no phrases.</p>
      </header>

      <section>
        <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-dim">by accent · lowest = breaks AI most</h2>
        {accents.length ? (
          <div className="grid gap-2">
            {accents.map((a) => (
              <Bar key={a.key} label={accentById(a.key)?.label ?? a.key} avg={a.avg} n={a.n} sub={a.n < MIN_N ? "early data" : undefined} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-dim">no runs yet — be the first.</p>
        )}
      </section>

      {states.length > 0 && (
        <section>
          <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-dim">by state</h2>
          <div className="grid grid-cols-2 gap-2">
            {states.map((s) => (
              <Bar key={s.key} label={s.key} avg={s.avg} n={s.n} />
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-dim">by model (pinned lanes, ≥ {MIN_N} runs)</h2>
        {models.length ? (
          <div className="grid gap-2">
            {models.map((m) => (
              <Bar key={m.key} label={m.key.replace("/", " ")} avg={m.avg} n={m.n} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-dim">not enough runs yet.</p>
        )}
      </section>

      {pick.length > 0 && (
        <section>
          <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-dim">speko&apos;s pick matched or beat every pinned lane</h2>
          <div className="grid grid-cols-2 gap-2">
            {pick.map((p) => (
              <div key={p.accent} className="rounded-xl border border-line bg-panel p-3">
                <div className="font-semibold">{accentById(p.accent)?.label ?? p.accent}</div>
                <div className="font-mono text-lg font-bold text-auto">{p.n ? Math.round((100 * p.wins) / p.n) : 0}%</div>
                <div className="text-[0.625rem] text-dim">of {p.n} run{p.n === 1 ? "" : "s"}</div>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
