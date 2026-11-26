"use client";
import { useEffect, useRef } from "react";

export function Waveform({ analyser, active }: { analyser: AnalyserNode | null; active: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !analyser || !active) return;
    const ctx = c.getContext("2d")!;
    const data = new Uint8Array(analyser.fftSize);
    let raf = 0;
    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = c.clientWidth * dpr;
      const h = c.clientHeight * dpr;
      if (c.width !== w) c.width = w;
      if (c.height !== h) c.height = h;
      analyser.getByteTimeDomainData(data);
      ctx.clearRect(0, 0, w, h);
      const bars = 48;
      const step = Math.floor(data.length / bars);
      const bw = w / bars;
      for (let i = 0; i < bars; i++) {
        let peak = 0;
        for (let j = 0; j < step; j++) peak = Math.max(peak, Math.abs(data[i * step + j] - 128) / 128);
        const bh = Math.max(3 * dpr, peak * h * 1.6);
        ctx.fillStyle = `hsl(${340 + i * 2}, 100%, ${55 + peak * 25}%)`;
        ctx.fillRect(i * bw + bw * 0.2, (h - bh) / 2, bw * 0.6, Math.min(h, bh));
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [analyser, active]);

  return <canvas ref={canvas} className="h-20 w-full" aria-hidden />;
}
