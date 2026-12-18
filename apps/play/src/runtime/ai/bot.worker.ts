/// <reference lib="webworker" />
/** Web Worker: runs the practice bot's search off the main thread. */
import { decideBotAction, type BotDecisionJob } from "./bot-decision";

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (event: MessageEvent<BotDecisionJob>) => {
  scope.postMessage(decideBotAction(event.data));
};
