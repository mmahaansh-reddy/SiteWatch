"use client";

import * as React from "react";

/**
 * A small explanation bubble: shows on hover / keyboard focus, and on tap (phones). Positioned with
 * `fixed` so it isn't clipped by scrolling tables. No dependency on a tooltip library.
 */
export function ExplainTip({ lines, children, label }: { lines: string[]; children: React.ReactNode; label?: string }) {
  const ref = React.useRef<HTMLButtonElement>(null);
  const [pos, setPos] = React.useState<{ top: number; left: number; above: boolean } | null>(null);
  const [pinned, setPinned] = React.useState(false);

  const show = React.useCallback(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const width = 300;
    const left = Math.min(Math.max(8, r.right - width), window.innerWidth - width - 8);
    const above = r.top > 180;
    setPos({ top: above ? r.top - 6 : r.bottom + 6, left, above });
  }, []);
  const hide = React.useCallback(() => {
    if (!pinned) setPos(null);
  }, [pinned]);

  React.useEffect(() => {
    if (!pinned) return;
    const close = (e: Event) => {
      if (e.target instanceof Node && ref.current?.contains(e.target)) return;
      setPinned(false);
      setPos(null);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [pinned]);

  return (
    <>
      <button
        ref={ref}
        type="button"
        className="cursor-help underline decoration-dotted underline-offset-4"
        aria-label={label ? `${label}: ${lines.join(" ")}` : lines.join(" ")}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        onClick={(e) => {
          e.stopPropagation();
          if (pinned) {
            setPinned(false);
            setPos(null);
          } else {
            show();
            setPinned(true);
          }
        }}
      >
        {children}
      </button>
      {pos ? (
        <div
          role="tooltip"
          className="bg-popover text-popover-foreground pointer-events-none fixed z-50 w-[300px] space-y-1 rounded-md border px-3 py-2 text-left text-xs leading-relaxed font-normal shadow-lg"
          style={{ top: pos.top, left: pos.left, transform: pos.above ? "translateY(-100%)" : undefined }}
        >
          {lines.map((l, i) => (
            <p key={i}>{l}</p>
          ))}
        </div>
      ) : null}
    </>
  );
}
