"use client";

import { useCallback, useEffect, useMemo } from "react";

import type { ChainEntry } from "@rift/protocol";
import { strictWhoMayAct } from "@rift/engine";

import type { BoardSlotProps } from "../slot-types";
import { promptForClient } from "../strict/strict-model";
import {
  chainControlIntent,
  chainDisplayEntry,
  chainPriority,
  chainResolveDestination,
} from "./chain-utils";

type ChainControlInput = Pick<
  BoardSlotProps,
  "state" | "viewerId" | "controlledPlayerIds" | "dispatch" | "dispatchAs" | "mode"
>;

/**
 * Resolve / approve state and actions for the chain, shared by the sidebar chain lane and the
 * on-board chain stack. `shortcuts` registers the S (resolve) / A (approve) keys; only one mounted
 * chain surface should own them.
 */
export function useChainControls(input: ChainControlInput, options: { shortcuts: boolean }) {
  const { state, viewerId, controlledPlayerIds, dispatch, dispatchAs, mode } = input;
  const priority = useMemo(() => chainPriority(state, viewerId, mode), [state, viewerId, mode]);
  const entries = useMemo(
    () => state.chainEntries.map((entry) => chainDisplayEntry(entry, state)),
    [state],
  );
  const top = entries[0] ?? null;
  const ownerId = top?.byPlayerId ?? null;
  const strictRoom = state.rulesMode === "strict" && state.phase === "in_game" && !!state.rules;
  const strictWho = useMemo(
    () => (strictRoom ? strictWhoMayAct(state) : null),
    [state, strictRoom],
  );
  const strictPrompt = useMemo(
    () => (strictRoom ? promptForClient(state, controlledPlayerIds) : null),
    [state, controlledPlayerIds, strictRoom],
  );
  const promptPending = !!strictPrompt;
  const canResolveAsOwner =
    mode !== "multiplayer" && !!ownerId && controlledPlayerIds.includes(ownerId);
  const canResolve = (priority.canResolve || canResolveAsOwner) && !promptPending;
  const canApprove = priority.canApprove && !promptPending;

  const resolve = useCallback(
    (entry: ChainEntry) => {
      if (!canResolve) return;
      const intent = chainControlIntent(state, {
        type: "chain_resolve" as const,
        entryId: entry.id,
        to: chainResolveDestination(entry),
      });
      if (entry.byPlayerId !== viewerId && canResolveAsOwner && dispatchAs) {
        dispatchAs(entry.byPlayerId, intent);
      } else {
        dispatch(intent);
      }
    },
    [canResolve, canResolveAsOwner, dispatch, dispatchAs, viewerId, state],
  );

  const approve = useCallback(
    (entry: ChainEntry) => {
      if (!priority.viewerIsParticipant) return;
      dispatch(
        chainControlIntent(state, {
          type: "chain_set_resolve_vote",
          entryId: entry.id,
          approved: !priority.viewerApproved,
        }),
      );
    },
    [dispatch, priority.viewerApproved, priority.viewerIsParticipant, state],
  );

  useEffect(() => {
    if (!options.shortcuts) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest("input, textarea, select, [contenteditable='true']")
      ) {
        return;
      }
      if (!top) return;
      const key = event.key.toLowerCase();
      if (key === "s" && canResolve) {
        event.preventDefault();
        resolve(top);
      } else if (key === "a" && canApprove) {
        event.preventDefault();
        approve(top);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [approve, canApprove, canResolve, resolve, top, options.shortcuts]);

  return {
    priority,
    entries,
    top,
    strictRoom,
    strictWho,
    strictPrompt,
    promptPending,
    canResolveAsOwner,
    canResolve,
    canApprove,
    resolve,
    approve,
  };
}
