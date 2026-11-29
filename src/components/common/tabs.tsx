"use client";

import * as React from "react";

/** Lightweight tabs that remember the open tab in the URL hash (shareable, survives reload). */
export function useHashTab<T extends string>(tabs: readonly T[], fallback: T): [T, (t: T) => void] {
  const [tab, setTab] = React.useState<T>(fallback);
  React.useEffect(() => {
    const read = () => {
      const h = window.location.hash.slice(1) as T;
      if (tabs.includes(h)) setTab(h);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [tabs]);
  const change = React.useCallback((t: T) => {
    setTab(t);
    history.replaceState(null, "", `#${t}`);
  }, []);
  return [tab, change];
}

export function TabBar<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: T; label: string; count?: number; alert?: boolean }[];
  value: T;
  onChange: (t: T) => void;
}) {
  return (
    <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto border-b">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap ${
            value === t.id ? "border-primary text-foreground" : "text-muted-foreground hover:text-foreground border-transparent"
          }`}
        >
          {t.label}
          {t.count ? (
            <span className={`ml-1.5 rounded-full px-1.5 text-xs tabular-nums ${t.alert ? "bg-destructive text-white" : "bg-muted"}`}>{t.count}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
