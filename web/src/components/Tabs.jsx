import { useId, useState } from 'react';

// Tabs that also work from the keyboard: arrow keys move between them.
export function Tabs({ tabs }) {
  const [activeId, setActiveId] = useState(tabs[0].id);
  const prefix = useId();
  const activeIndex = tabs.findIndex((tab) => tab.id === activeId);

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
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${prefix}-panel`} aria-labelledby={`${prefix}-tab-${activeId}`}>
        {tabs[activeIndex].content}
      </div>
    </div>
  );
}
