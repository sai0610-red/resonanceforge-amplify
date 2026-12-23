"use client";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export interface AgentTab { id: string; label: string; agent: string; icon: ReactNode; content: ReactNode }

/** Tabbed panel for the four agent outputs. Every panel is rendered; print shows all of them. */
export function AgentTabs({ tabs, title = "What the four AI agents wrote" }: { tabs: AgentTab[]; title?: string }) {
  const [active, setActive] = useState(0);
  const uid = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = tabs.length - 1;
    if (next >= 0) { e.preventDefault(); setActive(next); refs.current[next]?.focus(); }
  }

  return (
    <div className="card agent-tabs">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3 style={{ margin: 0 }}>{title}</h3>
        <span className="muted small">AI writes the explanation. It never sets the score.</span>
      </div>
      <div className="tablist" role="tablist" aria-label={title}>
        {tabs.map((t, i) => (
          <button key={t.id} ref={(el) => { refs.current[i] = el; }} type="button" role="tab" id={`${uid}-tab-${t.id}`}
            aria-selected={i === active} aria-controls={`${uid}-panel-${t.id}`} tabIndex={i === active ? 0 : -1}
            className={`tab ${i === active ? "is-active" : ""}`} onClick={() => setActive(i)} onKeyDown={(e) => onKey(e, i)}>
            <span className="tab-icon" aria-hidden>{t.icon}</span>
            <span className="tab-text"><b>{t.label}</b><span className="muted small">{t.agent}</span></span>
          </button>
        ))}
      </div>
      {tabs.map((t, i) => (
        <div key={t.id} role="tabpanel" id={`${uid}-panel-${t.id}`} aria-labelledby={`${uid}-tab-${t.id}`} className={`tabpanel ${i === active ? "is-active" : ""}`} hidden={i !== active} tabIndex={0}>
          <div className="print-only-heading"><b>{t.label}</b> · {t.agent}</div>
          {t.content}
        </div>
      ))}
    </div>
  );
}

const PATHS: Record<string, string> = {
  search: "M11 4a7 7 0 1 0 4.2 12.6L20 21.4 21.4 20l-4.8-4.8A7 7 0 0 0 11 4zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10z",
  blueprint: "M4 3h16v18H4V3zm2 2v14h12V5H6zm2 2h5v2H8V7zm0 4h8v2H8v-2zm0 4h6v2H8v-2z",
  calendar: "M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2H7zM5 9h14v11H5V9z",
  shield: "M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3zm0 2.2 6 2.2V11c0 3.9-2.5 7.4-6 8.8-3.5-1.4-6-4.9-6-8.8V6.4l6-2.2z",
};

export function Icon({ name }: { name: keyof typeof PATHS | string }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d={PATHS[name] ?? PATHS.search} /></svg>;
}
