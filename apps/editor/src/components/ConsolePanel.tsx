import { useEffect, useRef } from 'react';
import { formatLogEntry } from '@am-adventure/core';
import type { LogEntry } from '@am-adventure/core';
import { Button, ChevronDownIcon, ChevronUpIcon } from '@am-adventure/ui-components';

interface ConsolePanelProps {
  entries: LogEntry[];
  collapsed: boolean;
  onToggleCollapsed(): void;
  onClear(): void;
}

export function ConsolePanel({
  entries,
  collapsed,
  onToggleCollapsed,
  onClear,
}: ConsolePanelProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el && !collapsed) {
      el.scrollTop = el.scrollHeight;
    }
  }, [entries.length, collapsed]);

  return (
    <section className={collapsed ? 'console console--collapsed' : 'console'} aria-label="Console">
      <div className="panel__header console__header">
        <button
          type="button"
          className="console__toggle"
          onClick={onToggleCollapsed}
          aria-expanded={!collapsed}
          title={collapsed ? 'Show console' : 'Hide console'}
        >
          <span>Console</span>
          <span className="console__count">{entries.length}</span>
          {collapsed ? (
            <ChevronUpIcon width={14} height={14} aria-hidden="true" />
          ) : (
            <ChevronDownIcon width={14} height={14} aria-hidden="true" />
          )}
        </button>
        {!collapsed && (
          <Button small variant="ghost" onClick={onClear} title="Clear console">
            Clear
          </Button>
        )}
      </div>
      {!collapsed && (
        <div className="console__body" ref={listRef} role="log" aria-label="Log output">
          {entries.length === 0 ? (
            <p className="console__empty">No log entries yet.</p>
          ) : (
            entries.map((entry) => (
              <div key={entry.id} className={`console__line console__line--${entry.level}`}>
                {formatLogEntry(entry)}
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}
