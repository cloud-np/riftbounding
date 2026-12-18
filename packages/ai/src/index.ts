/** @rift/ai — on-device practice-bot AI (pure TS; safe to run in a Web Worker). */
export { pickAiAction, pickAiActionDetailed } from "./pick";
export type { AiDifficulty, PickAiOptions, PickAiResult } from "./pick";
export { WEIGHTS, evaluateRoom, terminalValue, unspentEnergy } from "./eval";
export { DEFAULT_NODE_BUDGET, searchBestIntent } from "./search";
export type { SearchOptions, SearchResult } from "./search";
