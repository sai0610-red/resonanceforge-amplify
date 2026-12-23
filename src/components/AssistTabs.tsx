"use client";
import { useState, type ReactNode } from "react";

export interface AssistTab { id: string; label: string; hint: string; content: ReactNode }

/** Section tabs for the report's work tools: test-drive sandbox and instant fix kit. Hidden in print. */
export function AssistTabs({ tabs }: { tabs: AssistTab[] }) {
  const [active, setActive] = useState(tabs[0]?.id);
  return (
    <section className="card assist no-print" aria-label="Put this report to work">
      <div className="eyebrow" style={{ color: "var(--navy-700)" }}>Put this report to work</div>
      <div className="assist-tablist" role="tablist" aria-label="Work tools">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" id={`assist-tab-${t.id}`} aria-selected={active === t.id} aria-controls={`assist-panel-${t.id}`}
            className={`assist-tab${active === t.id ? " active" : ""}`} onClick={() => setActive(t.id)}>
            <b>{t.label}</b><span className="small">{t.hint}</span>
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.id} role="tabpanel" id={`assist-panel-${t.id}`} aria-labelledby={`assist-tab-${t.id}`} hidden={active !== t.id}>
          {t.content}
        </div>
      ))}
    </section>
  );
}
