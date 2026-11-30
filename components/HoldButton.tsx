"use client";
import { useEffect, useRef } from "react";

/** Press-and-hold mic button with a 6 s progress ring. Pointer + keyboard (Space/Enter). */
export function HoldButton(props: {
  onStart: () => void;
  onStop: () => void;
  recording: boolean;
  disabled?: boolean;
  label: string;
  progress: () => number; // 0..1, polled each frame while recording
}) {
  const ring = useRef<SVGCircleElement>(null);
  const down = useRef(false);
  const progress = useRef(props.progress);
  progress.current = props.progress;
  const R = 92;
  const C = 2 * Math.PI * R;

  useEffect(() => {
    if (!props.recording) {
      if (ring.current) ring.current.style.strokeDashoffset = String(C);
      return;
    }
    let raf = 0;
    const tick = () => {
      if (ring.current) ring.current.style.strokeDashoffset = String(C * (1 - Math.min(1, progress.current())));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [props.recording, C]);

  const start = () => {
    if (props.disabled || down.current) return;
    down.current = true;
    props.onStart();
  };
  const stop = () => {
    if (!down.current) return;
    down.current = false;
    props.onStop();
  };

  return (
    <div className="relative grid h-[13rem] w-[13rem] place-items-center">
      <svg className="pointer-events-none absolute inset-0 -rotate-90" viewBox="0 0 208 208" aria-hidden>
        <circle cx="104" cy="104" r={R} fill="none" stroke="#26262c" strokeWidth="8" />
        <circle ref={ring} cx="104" cy="104" r={R} fill="none" stroke="#FF3B5C" strokeWidth="8" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C} />
      </svg>
      <button
        type="button"
        aria-pressed={props.recording}
        disabled={props.disabled}
        onPointerDown={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
          start();
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            start();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === " " || e.key === "Enter") stop();
        }}
        onContextMenu={(e) => e.preventDefault()}
        className={`no-select grid h-[10.75rem] w-[10.75rem] place-items-center rounded-full text-center text-lg font-bold leading-tight tracking-wide transition ${
          props.recording ? "scale-95 bg-bad text-white shadow-[0_0_60px_#ff3b5c88]" : "bg-white text-ink hover:scale-[1.02]"
        } disabled:cursor-not-allowed disabled:bg-white/20 disabled:text-white/50`}
      >
        <span className="px-4">{props.label}</span>
      </button>
    </div>
  );
}
