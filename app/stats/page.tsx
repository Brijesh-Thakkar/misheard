import { timingSafeEqual } from "node:crypto";
import type { Metadata } from "next";
import { env } from "@/lib/env";
import { FUNNEL, dayKey, readDay } from "@/lib/funnel";
import { getStatus } from "@/lib/guard";
import { kvIsDurable } from "@/lib/kv";
import { getBalanceUsd } from "@/lib/speko";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "stats — misheard", robots: { index: false, follow: false } };

function ok(token: unknown): boolean {
  if (typeof token !== "string" || !env.adminToken) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(env.adminToken);
  return a.length === b.length && timingSafeEqual(a, b);
}

const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : "—");

export default async function Stats({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  if (!ok(sp.token)) return <main className="p-8 text-dim">not found</main>;

  const daysBack = Math.min(30, Math.max(1, Number(sp.days) || 7));
  const days = Array.from({ length: daysBack }, (_, i) => dayKey(new Date(Date.now() - i * 86_400_000)));
  const data = await Promise.all(days.map((d) => readDay(d)));
  const [status, balance] = await Promise.all([getStatus(), getBalanceUsd()]);

  // funnel[event][source] and funnel[event][device]
  const bySrc: Record<string, Record<string, number>> = {};
  const byDev: Record<string, Record<string, number>> = {};
  const totals: Record<string, number> = {};
  const daily: Record<string, number> = {};
  for (const { funnel, daily: d } of data) {
    for (const [k, v] of Object.entries(funnel)) {
      const [ev, src, dev] = k.split("|");
      totals[ev] = (totals[ev] ?? 0) + v;
      ((bySrc[ev] ??= {})[src] = (bySrc[ev][src] ?? 0) + v);
      ((byDev[ev] ??= {})[dev] = (byDev[ev][dev] ?? 0) + v);
    }
    for (const [k, v] of Object.entries(d)) daily[k] = (daily[k] ?? 0) + v;
  }
  const sources = [...new Set(Object.values(bySrc).flatMap((m) => Object.keys(m)))].sort();
  const devices = ["desktop", "mobile", "inapp"];
  const accents = [...new Set(Object.keys(daily).filter((k) => k.includes("|")).map((k) => k.split("|")[1]))].sort();
  const k = (totals.shared_run_done ?? 0) / (totals.run_done || 1);

  const cell = "border-b border-line px-2 py-1.5 text-right font-mono";
  const head = "border-b border-line px-2 py-1.5 text-left text-xs uppercase tracking-wider text-dim";

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-8 text-sm">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-bold">stats · last {daysBack} days (IST)</h1>
        <div className="font-mono text-xs text-dim">
          mode {status.mode}
          {status.reason ? ` (${status.reason})` : ""} · today {status.runsToday}/{status.maxRunsPerDay} · speko balance {balance == null ? "—" : `$${balance.toFixed(2)}`} ·
          store {kvIsDurable() ? "redis" : "in-memory (not durable!)"}
        </div>
      </header>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["K-factor", k.toFixed(2), "shared_run_done / run_done"],
          ["live runs", String(totals.run_done ?? 0), ""],
          ["speko STT calls", String(daily.stt_calls ?? 0), `${daily.stt_seconds ?? 0} audio-sec billed (est.)`],
          ["judge calls", String(daily.judge_calls ?? 0), "cost-routed LLM"],
        ].map(([label, v, sub]) => (
          <div key={label} className="rounded-xl border border-line bg-panel p-3">
            <div className="text-xs text-dim">{label}</div>
            <div className="font-mono text-2xl font-bold">{v}</div>
            <div className="text-[0.625rem] text-dim">{sub}</div>
          </div>
        ))}
      </section>

      <section className="overflow-x-auto">
        <h2 className="mb-2 font-bold">funnel by source</h2>
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={head}>step</th>
              <th className={head}>total</th>
              <th className={head}>step conv.</th>
              {sources.map((s) => (
                <th key={s} className={head}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FUNNEL.map((ev, i) => (
              <tr key={ev}>
                <td className="border-b border-line px-2 py-1.5">{ev}</td>
                <td className={cell}>{totals[ev] ?? 0}</td>
                <td className={cell}>{i === 0 ? "" : pct(totals[ev] ?? 0, totals[FUNNEL[i - 1]] ?? 0)}</td>
                {sources.map((s) => (
                  <td key={s} className={cell}>{bySrc[ev]?.[s] ?? 0}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="overflow-x-auto">
        <h2 className="mb-2 font-bold">funnel by device</h2>
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={head}>step</th>
              {devices.map((d) => (
                <th key={d} className={head}>{d}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FUNNEL.map((ev) => (
              <tr key={ev}>
                <td className="border-b border-line px-2 py-1.5">{ev}</td>
                {devices.map((d) => (
                  <td key={d} className={cell}>{byDev[ev]?.[d] ?? 0}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="overflow-x-auto">
        <h2 className="mb-2 font-bold">per accent</h2>
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={head}>accent</th>
              <th className={head}>runs</th>
              <th className={head}>speko pick ≥ best pinned</th>
            </tr>
          </thead>
          <tbody>
            {accents.map((a) => (
              <tr key={a}>
                <td className="border-b border-line px-2 py-1.5">{a}</td>
                <td className={cell}>{daily[`runs_accent|${a}`] ?? 0}</td>
                <td className={cell}>
                  {pct(daily[`pick_win|${a}`] ?? 0, daily[`pick_n|${a}`] ?? 0)} <span className="text-dim">of {daily[`pick_n|${a}`] ?? 0}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
