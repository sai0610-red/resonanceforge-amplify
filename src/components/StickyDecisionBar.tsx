"use client";
import { useEffect, useState } from "react";
import { VerdictBadge } from "./ui";

export interface JumpLink { id: string; label: string }

/** Sticky glass bar that appears after the top decision card scrolls out of view. */
export function StickyDecisionBar({ anchorId, verdict, score, links, onPrint }: { anchorId: string; verdict: string; score: number; links: JumpLink[]; onPrint?: boolean }) {
  const [show, setShow] = useState(false);
  const [active, setActive] = useState<string>("");

  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const el = document.getElementById(anchorId);
      if (!el) { setShow(false); return; }
      setShow(el.getBoundingClientRect().bottom < 64);
      let current = "";
      for (const l of links) {
        const t = document.getElementById(l.id);
        if (t && t.getBoundingClientRect().top < 160) current = l.id;
      }
      setActive(current);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(check); };
    check();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); if (raf) cancelAnimationFrame(raf); };
  }, [anchorId, links]);

  const jump = (id: string) => {
    const t = document.getElementById(id);
    if (!t) return;
    if (t instanceof HTMLDetailsElement) t.open = true;
    t.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };

  return (
    <div className={`sticky-bar no-print ${show ? "is-visible" : ""}`} aria-hidden={!show}>
      <div className="container sticky-inner">
        <div className="sticky-left">
          <VerdictBadge verdict={verdict} />
          <span className="sticky-score"><b>{score.toFixed(1)}</b><span className="muted">/10</span></span>
        </div>
        <nav className="sticky-links" aria-label="Jump to section">
          {links.map((l) => (
            <button key={l.id} type="button" tabIndex={show ? 0 : -1} className={active === l.id ? "is-active" : ""} onClick={() => jump(l.id)}>{l.label}</button>
          ))}
          {onPrint && <button type="button" tabIndex={show ? 0 : -1} className="sticky-print" onClick={() => window.print()}>Print PDF</button>}
        </nav>
      </div>
    </div>
  );
}
