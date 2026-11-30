"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { ACCENTS, accentById } from "@/lib/accents";
import { emptyRace, eventsFromRecord, raceReducer } from "@/lib/client/race-state";
import { MAX_SECONDS, Recorder, micSupported } from "@/lib/client/recorder";
import { postSse } from "@/lib/client/sse";
import { initSource, source, track, viaShare } from "@/lib/client/track";
import type { Preset } from "@/lib/presets";
import type { RunEvent } from "@/lib/types";
import { AccentPicker } from "./AccentPicker";
import { HoldButton } from "./HoldButton";
import { Lane } from "./Lane";
import { PhraseInput } from "./PhraseInput";
import { PresetClips } from "./PresetClips";
import { ShareCard } from "./ShareCard";
import { Verdict } from "./Verdict";
import { Waveform } from "./Waveform";

const MAX_REF = 70;

type Phase = "home" | "arming" | "speaking" | "processing" | "racing" | "done";
type Status = { mode: "live" | "replay"; banner: "cooling" | "busy" | null };

export function App(props: { initialStatus: Status; inApp: boolean; record: boolean; admin: string | null; autoPreset: string | null }) {
  const [phrase, setPhrase] = useState("");
  const [accent, setAccent] = useState(ACCENTS[0].id);
  const [state, setState] = useState("");
  const [phase, setPhase] = useState<Phase>("home");
  const [status, setStatus] = useState<Status>(props.initialStatus);
  const [note, setNote] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [highlightPresets, setHighlightPresets] = useState(false);
  const [replayOf, setReplayOf] = useState<Preset | null>(null);
  const [race, dispatch] = useReducer(raceReducer, emptyRace);
  const [micOk, setMicOk] = useState<boolean | null>(null);
  const [lastWav, setLastWav] = useState<Uint8Array | null>(null);
  const rec = useRef<Recorder | null>(null);
  const holding = useRef(false);
  const autoStop = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const audioEl = useRef<HTMLAudioElement | null>(null);
  const raceTop = useRef<HTMLDivElement>(null);

  const live = status.mode === "live" && micOk !== false;
  const [frame, setFrame] = useState<{ w: number; h: number } | null>(null);
  const autoPlayed = useRef(false);

  // ?record=1 → a fixed 4:5 frame sized to the screen; type scales with the frame.
  useEffect(() => {
    if (!props.record) return;
    const fit = () => {
      const w = Math.floor(Math.min(window.innerWidth, window.innerHeight * 0.8));
      setFrame({ w, h: Math.floor(w * 1.25) });
      // Root font ∝ frame width: layout is in rem, so the frame fits identically at any size.
      document.documentElement.style.fontSize = `${Math.max(16, w / 28).toFixed(2)}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => {
      window.removeEventListener("resize", fit);
      document.documentElement.style.fontSize = "";
    };
  }, [props.record]);

  useEffect(() => {
    initSource();
    track("view");
    setMicOk(micSupported() ? null : false);
    fetch("/api/presets")
      .then((r) => r.json())
      .then((p: Preset[]) => setPresets(Array.isArray(p) ? p : []))
      .catch(() => {});
    return () => rec.current?.dispose();
  }, []);

  const goPresets = useCallback((msg: string | null) => {
    setNote(msg);
    setHighlightPresets(true);
    setPhase("home");
    setTimeout(() => document.getElementById("presets")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  }, []);

  const stopReplay = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    audioEl.current?.pause();
  };

  const reset = () => {
    stopReplay();
    setReplayOf(null);
    setNote(null);
    setPhase("home");
    dispatch({ type: "start", tag: "", board: { tag: "", path: "", rankedBy: "", carriedFrom: null, size: 0 }, lanes: [] });
  };

  const onEvent = useCallback(
    (e: RunEvent) => {
      if (e.type === "rejected") {
        setNote(e.message);
        setPhase("home");
        return;
      }
      if (e.type === "mode") {
        if (e.reason.includes("cooling")) setStatus({ mode: "replay", banner: "cooling" });
        goPresets(e.reason);
        return;
      }
      if (e.type === "start") setPhase("racing");
      if (e.type === "result") setPhase("done");
      dispatch(e);
    },
    [goPresets],
  );

  // ---- live run -----------------------------------------------------------
  const send = async (wav: Uint8Array) => {
    setPhase("processing");
    setLastWav(wav);
    const fd = new FormData();
    fd.append("audio", new Blob([wav as BlobPart], { type: "audio/wav" }), "clip.wav");
    fd.append("reference", phrase);
    fd.append("accent", accent);
    if (state) fd.append("state", state);
    fd.append("ref", source());
    if (viaShare()) fd.append("via_share", "1");
    try {
      await postSse("/api/run", fd, onEvent);
    } catch {
      goPresets("the live arena hiccuped — here are the preset runs.");
    }
  };

  const startHold = async () => {
    setNote(null);
    if (!phrase.trim()) {
      setShake(true);
      setTimeout(() => setShake(false), 500);
      setNote("type the phrase you're going to say first ☝️");
      return;
    }
    if (!live) return goPresets(micOk === false ? "no mic here — watch a saved run instead." : null);
    holding.current = true;
    if (!rec.current?.ready) {
      setPhase("arming");
      try {
        rec.current ??= new Recorder();
        await rec.current.init();
        setMicOk(true);
        track("mic_granted");
      } catch {
        setMicOk(false);
        return goPresets(props.inApp ? "this in-app browser blocks the mic — open in your browser, or watch a saved run." : "mic blocked — allow it in your browser settings, or watch a saved run.");
      }
      if (!holding.current) {
        setPhase("home");
        setNote("mic's on — now hold the button and say it 🎙️");
        return;
      }
    }
    try {
      rec.current!.start();
      setPhase("speaking");
      autoStop.current = setTimeout(() => void endHold(), MAX_SECONDS * 1000);
    } catch {
      goPresets("couldn't start recording here — watch a saved run instead.");
    }
  };

  const endHold = async () => {
    holding.current = false;
    if (autoStop.current) clearTimeout(autoStop.current);
    autoStop.current = null;
    const r = rec.current;
    if (!r || r.elapsed() === 0) return; // not recording (e.g. released during the mic prompt)
    setPhase("processing");
    try {
      const out = await r.stop();
      if (!out || out.seconds < 0.6) {
        setPhase("home");
        setNote("didn't catch that — hold the button the whole time you speak.");
        return;
      }
      await send(out.wav);
    } catch {
      goPresets("your browser's audio format tripped us up — watch a saved run instead.");
    }
  };

  // ---- preset replay (zero credits, real saved results) --------------------
  const playPreset = (p: Preset) => {
    stopReplay();
    setNote(null);
    setReplayOf(p);
    setHighlightPresets(false);
    track("preset_played");
    setPhrase(p.record.reference);
    const acc = ACCENTS.find((a) => a.id === p.record.accent);
    if (acc) setAccent(acc.id);
    if (p.hasAudio) {
      audioEl.current ??= new Audio();
      audioEl.current.src = `/api/presets/audio?slot=${encodeURIComponent(p.slot)}`;
      void audioEl.current.play().catch(() => {});
    }
    for (const { at, e } of eventsFromRecord(p.record)) {
      timers.current.push(setTimeout(() => onEvent(e), at + (p.hasAudio ? 600 : 0)));
    }
    setTimeout(() => raceTop.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  };

  useEffect(() => {
    if (!props.autoPreset || autoPlayed.current || !presets.length) return;
    const p = presets.find((x) => x.slot === props.autoPreset);
    if (!p) return;
    autoPlayed.current = true;
    const t = setTimeout(() => playPreset(p), 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presets, props.autoPreset]);

  const recording = phase === "speaking";
  const busy = phase === "processing" || phase === "racing";
  const showRace = phase === "racing" || phase === "done";
  const bestId = race.record?.bestId ?? null;
  const worstId = race.record?.worstId ?? null;
  const board = race.board;
  const boardLang = board ? board.carriedFrom ?? board.tag : null;

  const rec4x5 = props.record;
  const main = (
    <main
      className={rec4x5 ? "relative flex flex-col justify-center gap-4 overflow-hidden px-4 py-4" : "mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 px-4 pb-16 pt-8"}
      style={rec4x5 && frame ? { width: frame.w, height: frame.h } : undefined}
    >
      {!props.record && status.banner && (
        <div className={`rounded-xl px-4 py-2 text-center text-sm ${status.banner === "cooling" ? "bg-auto/15 text-auto" : "bg-white/5 text-dim"}`}>
          {status.banner === "cooling" ? "the live arena is cooling down — preset runs are still on 🔥" : "it's busy in here today — live runs may pause soon"}
        </div>
      )}

      {!showRace && (
        <>
          <header className="text-center">
            <h1 className="text-[clamp(2.2rem,9vw,3.6rem)] font-bold leading-[0.95] tracking-tight">
              how badly does <span className="text-bad">AI</span> mishear you?
            </h1>
            {!props.record && <p className="mt-3 text-sm text-dim">5 speech-to-text AIs race to hear you. one is picked by Speko&apos;s router.</p>}
          </header>

          {props.inApp && !rec4x5 && (
            <div className="rounded-xl border border-auto/40 bg-auto/10 px-4 py-3 text-sm text-auto">
              in-app browsers often block the mic. tap <b>⋯ → open in browser</b> to play live — or watch a saved run 👇
            </div>
          )}
          {props.inApp && !rec4x5 && (
            <div id="presets">
              <PresetClips presets={presets} onPlay={playPreset} highlight={highlightPresets} lead />
            </div>
          )}

          <AnimatePresence mode="wait">
            {recording || phase === "processing" ? (
              <motion.div key="speaking" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-center">
                <div className="text-xs uppercase tracking-[0.2em] text-bad">{recording ? "● say it now" : "sending to 5 AIs…"}</div>
                <div className="mt-3 break-words text-[clamp(2rem,9vw,3.5rem)] font-bold leading-tight">{phrase}</div>
                <Waveform analyser={rec.current?.analyser ?? null} active={recording} />
              </motion.div>
            ) : (
              <motion.div key="form" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col gap-4">
                <PhraseInput value={phrase} onChange={setPhrase} max={MAX_REF} shake={shake} disabled={busy} compact={rec4x5} />
                <AccentPicker accent={accent} onAccent={setAccent} state={state} onState={setState} disabled={busy} hideState={rec4x5} />
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex flex-col items-center gap-3">
            <HoldButton
              recording={recording}
              disabled={busy || !live}
              label={!live ? (micOk === false ? "no mic here" : "cooling down") : phase === "arming" ? "allow the mic…" : recording ? "release when done" : phase === "processing" ? "sending…" : "HOLD TO SAY IT"}
              onStart={() => void startHold()}
              onStop={() => void endHold()}
              progress={() => (rec.current?.elapsed() ?? 0) / MAX_SECONDS}
            />
            {note && <p className="max-w-sm text-center text-sm text-auto">{note}</p>}
            {!props.record && <p className="text-center text-xs text-dim">audio isn&apos;t stored. your text is only visible if you share it.</p>}
          </div>

          {!props.inApp && !rec4x5 && (
            <div id="presets">
              <PresetClips presets={presets} onPlay={playPreset} highlight={highlightPresets} disabled={busy} />
            </div>
          )}
          {!props.record && (
            <nav className="flex justify-center gap-4 text-xs text-dim">
              <a href="/leaderboard" className="underline-offset-4 hover:underline">which accent breaks AI most? →</a>
            </nav>
          )}
        </>
      )}

      {showRace && (
        <section ref={raceTop} className="flex flex-col gap-3">
          <div className="text-center">
            <div className="text-xs uppercase tracking-[0.2em] text-dim">
              {replayOf && !rec4x5 ? `replay of a saved run · ${replayOf.label}` : `${accentById(replayOf?.record.accent ?? accent)?.label ?? ""} · ${board?.tag ?? ""}`}
            </div>
            <div className={`break-words font-bold leading-tight ${rec4x5 ? "mt-1 text-[1.35rem]" : "mt-2 text-[clamp(1.5rem,6vw,2.5rem)]"}`}>&ldquo;{replayOf ? replayOf.record.reference : phrase}&rdquo;</div>
          </div>

          {!(rec4x5 && phase === "done") && (
            <div className="flex flex-col gap-2">
              {race.lanes.map((l, i) => (
                <Lane key={l.id} lane={l} idx={i} pick={race.spekoPick} best={phase === "done" && l.id === bestId} worst={phase === "done" && l.id === worstId} boardLang={boardLang} compact={rec4x5} />
              ))}
            </div>
          )}
          {phase === "racing" && <p className="text-center text-xs text-dim">{race.lanes.every((l) => l.status !== "running") ? "judging…" : "racing…"}</p>}
          {board && !props.record && (
            <p className="text-center text-[0.625rem] text-dim">
              lanes = speko&apos;s benchmark board for {board.tag}
              {board.carriedFrom ? ` (no ${board.tag}-specific data yet, so the ${board.carriedFrom} board)` : ""}, best-ranked routable model per vendor + deepgram nova-3. same clip to every lane.
            </p>
          )}

          {phase === "done" && race.record && (
            <>
              <Verdict record={race.record} compact={rec4x5} />
              {race.record.verdict === "failed" && !rec4x5 && <PresetClips presets={presets} onPlay={playPreset} />}
              {!rec4x5 && (
                <ShareCard record={race.record} id={race.savedId ?? race.record.id ?? null} isReplay={!!replayOf} admin={props.admin} lastWav={replayOf ? null : lastWav} />
              )}
              {!rec4x5 && (
                <div className="flex justify-center">
                  <button type="button" onClick={reset} className="rounded-full bg-white px-6 py-3 font-bold text-ink">
                    try another
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </main>
  );

  if (!rec4x5) return main;
  return <div className="grid min-h-dvh place-items-center overflow-hidden bg-ink">{frame ? main : null}</div>;
}
