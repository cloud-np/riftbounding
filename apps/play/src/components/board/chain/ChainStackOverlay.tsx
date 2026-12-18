"use client";

import { AnimatePresence, motion } from "framer-motion";

import { createTranslator } from "@rift/i18n";
import type { ChainEntry } from "@rift/protocol";

import { CardBack } from "../card/CardBack";
import { CardFullFace } from "../card/CardFullFace";
import type { BoardSlotProps } from "../slot-types";
import { strictChainStatus } from "../strict/strict-model";
import { useAnimationLevel } from "../theme/motion";
import { prioritySummary } from "./chain-utils";
import { useChainControls } from "./useChainControls";

const t = createTranslator("en");

/** How many chain entries are drawn as cards; deeper ones collapse into a "+N" badge. */
export const CHAIN_STACK_VISIBLE = 4;

/** Cascade geometry for an entry `depth` levels below the top of the chain (exported for tests). */
export function chainStackPose(depth: number): { y: number; x: number; scale: number; dim: number } {
  return {
    // Cards scale from their bottom edge, so the lift must exceed the height they lose.
    y: -depth * 74,
    x: -depth * 22,
    scale: Math.pow(0.9, depth),
    dim: Math.max(0.45, 1 - depth * 0.18),
  };
}

const BUTTON =
  "pointer-events-auto min-h-[2.2rem] w-full rounded-[0.35rem] border px-3 text-[0.86rem] font-extrabold tracking-[0.02em] transition-[transform,filter,background-color,border-color] duration-150 disabled:cursor-default";
const BUTTON_ACTIVE =
  "border-[rgba(240,212,138,0.85)] bg-[linear-gradient(180deg,rgba(150,118,58,0.98),rgba(98,74,34,0.98))] text-[#fff6dc] shadow-[0_0_18px_rgba(240,212,138,0.35)] enabled:hover:-translate-y-px enabled:hover:brightness-110";
const BUTTON_APPROVED =
  "border-[rgba(164,238,204,0.7)] bg-[linear-gradient(180deg,rgba(39,88,74,0.98),rgba(24,62,54,0.96))] text-[#dffbef]";
const BUTTON_IDLE =
  "border-[rgba(181,185,189,0.26)] bg-[rgba(40,40,42,0.9)] text-[#c6c9cd]";

function StackCard({ entry, viewerId }: { entry: ChainEntry; viewerId: string }) {
  const hidden = entry.card.hidden || entry.card.isPlaceholder || !entry.card.name.trim();
  const side = entry.byPlayerId === viewerId ? "self" : "opponent";
  return (
    <div className="absolute inset-0 overflow-hidden rounded-[0.7rem] shadow-[0_1.2rem_2.6rem_rgba(0,0,0,0.6)]">
      {hidden ? (
        <CardBack slot="deck" side={side} />
      ) : (
        <CardFullFace card={entry.card} profile="preview" side={side} />
      )}
    </div>
  );
}

/**
 * MTG Arena style stack: while the side panel is hidden, chain entries (cards being played and
 * resolving) are shown large on the right of the board. New entries fly in from their caster's
 * side; a resolving entry flashes and leaves. The Resolve / Approve control sits underneath.
 */
export function ChainStackOverlay(props: BoardSlotProps) {
  const level = useAnimationLevel();
  const animate = level !== "off";
  const controls = useChainControls(props, { shortcuts: true });
  const { entries, top, priority, canResolve, canApprove, canResolveAsOwner, promptPending } = controls;
  const visible = entries.slice(0, CHAIN_STACK_VISIBLE);
  const hiddenCount = Math.max(0, entries.length - visible.length);
  const status =
    (controls.strictRoom
      ? strictChainStatus(props.state, controls.strictWho, props.controlledPlayerIds, t, controls.strictPrompt)
      : null) ?? prioritySummary(priority, t);
  const isOwner = priority.viewerIsOwner || canResolveAsOwner;
  const fromSelf = (entry: ChainEntry) => entry.byPlayerId === props.viewerId;

  return (
    <div
      data-chain-stack-overlay="true"
      data-chain-count={entries.length}
      className="pointer-events-none absolute right-[calc(var(--battlefield-side-gap,6rem)+0.8rem)] top-1/2 z-[160] flex w-[clamp(10.5rem,14.5vw,16.5rem)] -translate-y-[46%] flex-col items-stretch gap-3"
    >
      <div className="relative w-full" style={{ aspectRatio: "1 / 1.392857" }}>
        <AnimatePresence initial={false}>
          {[...visible].reverse().map((entry) => {
            const depth = visible.indexOf(entry);
            const pose = chainStackPose(depth);
            return (
              <motion.div
                key={entry.id}
                data-chain-stack-card={entry.id}
                // Target arrows start from the chain card (TargetArrowOverlay anchor lookup).
                data-chain-entry-id={entry.id}
                data-chain-card-id={entry.card.id}
                data-chain-stack-depth={depth}
                className="absolute inset-0 origin-bottom"
                style={{ zIndex: 20 - depth, filter: `brightness(${pose.dim})` }}
                initial={
                  animate
                    ? {
                        opacity: 0,
                        x: fromSelf(entry) ? -260 : -200,
                        y: fromSelf(entry) ? 260 : -260,
                        scale: 0.45,
                        rotate: fromSelf(entry) ? -10 : 10,
                      }
                    : false
                }
                animate={{ opacity: 1, x: pose.x, y: pose.y, scale: pose.scale, rotate: 0 }}
                exit={
                  animate
                    ? {
                        opacity: [1, 1, 0],
                        scale: [pose.scale, pose.scale * 1.08, pose.scale * 0.6],
                        x: [pose.x, pose.x, pose.x - 220],
                        filter: ["brightness(1)", "brightness(1.7)", "brightness(1)"],
                        transition: { duration: 0.6, times: [0, 0.35, 1], ease: "easeInOut" },
                      }
                    : { opacity: 0, transition: { duration: 0 } }
                }
                transition={
                  animate ? { type: "spring", stiffness: 300, damping: 30, mass: 0.8 } : { duration: 0 }
                }
              >
                <StackCard entry={entry} viewerId={props.viewerId} />
                {depth === 0 ? (
                  <span className="absolute -top-[1.6rem] left-0 max-w-full truncate rounded-full border border-[rgba(240,212,138,0.45)] bg-[rgba(14,12,10,0.85)] px-2 py-[0.15rem] text-[0.7rem] font-semibold text-[#f0d48a]">
                    {entry.byPlayerName}
                  </span>
                ) : null}
              </motion.div>
            );
          })}
        </AnimatePresence>
        {hiddenCount > 0 ? (
          <span className="absolute -left-3 -top-3 z-30 rounded-full border border-[rgba(240,212,138,0.6)] bg-[rgba(14,12,10,0.92)] px-2 py-[0.1rem] text-[0.72rem] font-bold text-[#f0d48a]">
            +{hiddenCount}
          </span>
        ) : null}
      </div>

      {top ? (
        <div className="grid gap-1.5">
          {isOwner ? (
            <button
              type="button"
              className={`${BUTTON} ${canResolve ? BUTTON_ACTIVE : BUTTON_IDLE}`}
              disabled={!canResolve}
              title={
                promptPending
                  ? (t("rules.ui.answerPromptFirst") ?? "Answer the pending choice first")
                  : (t("sim.resolveShortcut") ?? "Resolve (S)")
              }
              onClick={() => controls.resolve(top)}
              data-testid="chain-stack-resolve"
            >
              {t("sim.resolveShortcut") ?? "Resolve (S)"}
            </button>
          ) : (
            <button
              type="button"
              className={`${BUTTON} ${priority.viewerApproved ? BUTTON_APPROVED : canApprove ? BUTTON_ACTIVE : BUTTON_IDLE}`}
              disabled={!canApprove}
              onClick={() => controls.approve(top)}
              data-testid="chain-stack-approve"
            >
              {priority.viewerApproved
                ? (t("sim.chainApprovedShortcut") ?? "Chain approved (A)")
                : (t("sim.approveShortcut") ?? "Approve (A)")}
            </button>
          )}
          {status ? (
            <p className="m-0 rounded-[0.3rem] bg-[rgba(10,12,16,0.72)] px-2 py-1 text-center text-[0.72rem] text-[#cfd6e0]">
              {status}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
