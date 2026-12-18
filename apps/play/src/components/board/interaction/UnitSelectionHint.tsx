"use client";

import { selectionHintText } from "./unit-selection";

/**
 * Persistent instruction while one or more Units are selected for a group Standard Move.
 * Static (no pulse) so it is identical under `prefers-reduced-motion`; the Esc key is a real
 * affordance, not decoration.
 */
export function UnitSelectionHint({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="unit-selection-hint"
      data-selected-count={count}
      className="pointer-events-none fixed bottom-[5.1rem] left-1/2 z-151 inline-flex max-w-[calc(100%-1rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-x-[0.4rem] gap-y-[0.18rem] rounded-[0.3rem] border border-[rgba(240,212,138,0.55)] bg-[rgba(16,14,11,0.94)] px-[0.7rem] py-[0.38rem] text-center text-[0.72rem] font-semibold leading-[1.25] text-[#f5e7c5] shadow-[0_8px_20px_rgba(2,7,18,0.55),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-sm"
    >
      <span className="tabular-nums text-[var(--rb-gold-bright,#f0d48a)]">
        {selectionHintText(count)}
      </span>
      <span className="text-[#cfc2a5]">
        ·{" "}
        <kbd className="rounded-[0.14rem] border border-[rgba(240,212,138,0.42)] bg-black/30 px-[0.24rem] py-[0.02rem] text-[0.66rem] font-bold text-[var(--rb-gold-bright,#f0d48a)]">
          Esc
        </kbd>{" "}
        to clear
      </span>
    </div>
  );
}
