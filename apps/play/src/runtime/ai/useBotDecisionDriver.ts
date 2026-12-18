"use client";

import { useEffect } from "react";

import type { BotDecisionRequestMessage } from "@rift/protocol";

import type { BotDecisionJob, BotDecisionResult } from "./bot-decision";

/** Give up on a worker answer before the server's own 8 s fallback kicks in. */
export const BOT_WORKER_DEADLINE_MS = 6000;

interface BotDecisionRuntime {
  onBotDecisionRequest(listener: (request: BotDecisionRequestMessage) => void): () => void;
  sendBotDecision(botId: string, requestId: string, intent: BotDecisionResult["intent"]): boolean;
}

/**
 * Answers the server's `bot_decision_request`s for practice bots that compute on this device.
 * The search runs in a Web Worker; on any failure the hook replies `null` and the server picks.
 */
export function useBotDecisionDriver(runtime: BotDecisionRuntime | null | undefined): void {
  useEffect(() => {
    if (!runtime || typeof window === "undefined") return;
    let worker: Worker | null = null;
    let disposed = false;
    const answered = new Set<string>();
    const pending = new Map<string, { botId: string; timer: number }>();

    const reply = (requestId: string, intent: BotDecisionResult["intent"]) => {
      const entry = pending.get(requestId);
      if (!entry || answered.has(requestId) || disposed) return;
      window.clearTimeout(entry.timer);
      pending.delete(requestId);
      answered.add(requestId);
      runtime.sendBotDecision(entry.botId, requestId, intent);
    };

    const ensureWorker = (): Worker | null => {
      if (worker) return worker;
      if (typeof Worker === "undefined") return null;
      try {
        worker = new Worker(new URL("./bot.worker.ts", import.meta.url), { type: "module" });
        worker.onmessage = (event: MessageEvent<BotDecisionResult>) => {
          reply(event.data.requestId, event.data.intent);
        };
        worker.onerror = () => {
          // A crashed worker: decline everything in flight and start fresh next time.
          worker?.terminate();
          worker = null;
          for (const requestId of [...pending.keys()]) reply(requestId, null);
        };
      } catch {
        worker = null;
      }
      return worker;
    };

    const unsubscribe = runtime.onBotDecisionRequest((request) => {
      if (answered.has(request.requestId) || pending.has(request.requestId)) return;
      const timer = window.setTimeout(() => {
        // Too slow: restart the worker so a runaway search cannot pile up.
        worker?.terminate();
        worker = null;
        reply(request.requestId, null);
      }, BOT_WORKER_DEADLINE_MS);
      pending.set(request.requestId, { botId: request.botId, timer });
      const job: BotDecisionJob = {
        requestId: request.requestId,
        botId: request.botId,
        difficulty: request.difficulty,
        view: request.view,
      };
      const target = ensureWorker();
      if (!target) {
        reply(request.requestId, null);
        return;
      }
      target.postMessage(job);
    });

    return () => {
      disposed = true;
      unsubscribe();
      for (const entry of pending.values()) window.clearTimeout(entry.timer);
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }, [runtime]);
}
