"use client";
import { useEffect } from "react";
import { accentById } from "@/lib/accents";
import { initSource, markViaShare, source, track } from "@/lib/client/track";
import type { RunRecord } from "@/lib/types";
import { Lane } from "./Lane";
import { MiniLaneChart } from "./ShareCard";
import { Verdict } from "./Verdict";

export function ResultView({ record }: { record: RunRecord }) {
  useEffect(() => {
    initSource();
    markViaShare();
    track("shared_view");
  }, []);
  const boardLang = record.board.carriedFrom ?? record.board.tag;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-4 px-4 pb-16 pt-8">
      <div className="text-center">
        <div className="text-xs uppercase tracking-[0.2em] text-dim">
          {accentById(record.accent)?.label ?? record.accent} · {record.tag} · {new Date(record.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
        </div>
        <div className="mt-2 break-words text-[clamp(1.5rem,6vw,2.5rem)] font-bold leading-tight">&ldquo;{record.reference}&rdquo;</div>
      </div>
      <Verdict record={record} />
      <a href={`/?via=share&ref=${encodeURIComponent(source())}`} className="mx-auto rounded-full bg-white px-8 py-4 text-lg font-bold text-ink">
        try yours →
      </a>
      <div className="rounded-2xl border border-line bg-panel p-4">
        <MiniLaneChart record={record} />
      </div>
      <div className="flex flex-col gap-2">
        {record.lanes.map((l, i) => (
          <Lane key={l.id} lane={l} idx={i} pick={record.spekoPick} best={l.id === record.bestId} worst={l.id === record.worstId} boardLang={boardLang} />
        ))}
      </div>
      <p className="text-center text-[0.625rem] text-dim">
        same clip sent to every lane. lanes picked from speko&apos;s benchmark board for {record.tag}; the orange lane was routed automatically by speko.
        audio was not stored.
      </p>
    </main>
  );
}
