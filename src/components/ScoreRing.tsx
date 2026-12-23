"use client";
import { useEffect, useState } from "react";

const COLOR: Record<string, string> = { ready: "#10b981", needs: "#f59e0b", not: "#f43f5e" };

export function verdictTone(verdict: string): "ready" | "needs" | "not" {
  return verdict === "Ready for pilot" ? "ready" : verdict === "Needs work" ? "needs" : "not";
}

/** Circular readiness gauge (1-10). The arc animates with stroke-dashoffset; the number counts up. */
export function ScoreRing({ value, verdict, size = 148, label = "Overall", dark = false }: { value: number; verdict: string; size?: number; label?: string; dark?: boolean }) {
  const tone = verdictTone(verdict);
  const stroke = Math.max(8, Math.round(size / 13));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, value / 10));
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(value);

  useEffect(() => { const id = requestAnimationFrame(() => setMounted(true)); return () => cancelAnimationFrame(id); }, []);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const from = shown;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = reduce ? 1 : Math.min(1, (t - t0) / 700);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round((from + (value - from) * eased) * 10) / 10);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const offset = c * (1 - (mounted ? pct : 0));
  return (
    <div className={`ring ${dark ? "ring-dark" : ""}`} style={{ width: size, height: size }} role="meter" aria-label={`${label} readiness`} aria-valuemin={1} aria-valuemax={10} aria-valuenow={value}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={dark ? "rgba(255,255,255,.12)" : "#e6edf6"} strokeWidth={stroke} />
        <circle className="ring-arc" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={COLOR[tone]} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={offset} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <div className="ring-center">
        <div className="ring-value" style={{ fontSize: size * 0.26 }}>{shown.toFixed(1)}</div>
        <div className="ring-label">{label} / 10</div>
      </div>
    </div>
  );
}
