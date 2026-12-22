import { useEffect, useId, useRef, useState } from 'react';

// Tabs that also work from the keyboard: arrow keys move between them. A tab can
// have `newest`, any value that changes when there is something new to see. A dot
// then shows until the tab is opened.
export function Tabs({ tabs }) {
  const [activeId, setActiveId] = useState(tabs[0].id);
  const prefix = useId();
  const seen = useRef({});
  const activeIndex = tabs.findIndex((tab) => tab.id === activeId);

  function hasNews({ id, newest }) {
    if (newest === undefined || id === activeId) return false;
    seen.current[id] ??= newest; // what was there at the start is not news
    return seen.current[id] !== newest;
  }
  // Remember what the open tab is showing, once it is on screen.
  useEffect(() => { seen.current[activeId] = tabs[activeIndex].newest; });

  function onKeyDown(event) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = tabs[(activeIndex + step + tabs.length) % tabs.length];
    setActiveId(next.id);
    document.getElementById(`${prefix}-tab-${next.id}`).focus();
  }

  return (
    <div className="tabs">
      <div role="tablist" className="tab-list" onKeyDown={onKeyDown}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${prefix}-tab-${tab.id}`}
            aria-selected={tab.id === activeId}
            aria-controls={`${prefix}-panel`}
            tabIndex={tab.id === activeId ? 0 : -1}
            onClick={() => setActiveId(tab.id)}
          >
            {tab.label}
            {hasNews(tab) && <span className="tab-dot"><span className="sr-only"> (new)</span></span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" tabIndex={0} id={`${prefix}-panel`} aria-labelledby={`${prefix}-tab-${activeId}`}>
        {tabs[activeIndex].content}
      </div>
    </div>
  );
}
