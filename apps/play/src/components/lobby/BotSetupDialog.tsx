"use client";

import { useEffect, useMemo, useState } from "react";

import { listAiOpponentDecks, type AiOpponentDeck } from "@rift/cards";
import { createTranslator } from "@rift/i18n";
import type { BotDifficulty } from "@rift/protocol";

import { Modal } from "@/components/ui/Modal";
import {
  goldActionButton,
  neutralButton,
  segmentedActive,
  segmentedButton,
  segmentedInactive,
} from "@/components/ui/buttonStyles";

const t = createTranslator("en");
const tx = (key: string, fallback: string) => t(key) ?? fallback;

export const RANDOM_BOT_DECK = "__random__";

const DIFFICULTIES: { id: BotDifficulty; label: string; fallback: string }[] = [
  { id: "random", label: "sim.botDifficultyRandom", fallback: "Random" },
  { id: "low", label: "sim.botDifficultyLow", fallback: "Low" },
  { id: "medium", label: "sim.botDifficultyMedium", fallback: "Medium" },
  { id: "high", label: "sim.botDifficultyHigh", fallback: "High" },
];

function difficultyHint(difficulty: BotDifficulty): string {
  if (difficulty === "random")
    return tx("sim.botDifficultyRandomHint", "Picks a random legal action. Runs on the server.");
  if (difficulty === "low")
    return tx(
      "sim.botDifficultyLowHint",
      "Thinks a few moves ahead and goes for conquers. Runs on your device.",
    );
  return tx("sim.botDifficultyPlaceholderHint", "Not built yet: plays like Random for now.");
}

export interface BotMatchChoice {
  difficulty: BotDifficulty;
  deck: AiOpponentDeck;
}

/** Resolve the dialog's deck selection (a deck id or the random sentinel) to a concrete deck. */
export function resolveBotDeck(
  decks: readonly AiOpponentDeck[],
  selection: string,
  random: () => number = Math.random,
): AiOpponentDeck | null {
  if (decks.length === 0) return null;
  if (selection === RANDOM_BOT_DECK) {
    const index = Math.min(decks.length - 1, Math.floor(random() * decks.length));
    return decks[index] ?? null;
  }
  return decks.find((deck) => deck.id === selection) ?? null;
}

export interface BotSetupDialogProps {
  open: boolean;
  busy?: boolean;
  onClose: () => void;
  onStart: (choice: BotMatchChoice) => void;
}

/** Practice vs Bot setup: pick the AI difficulty and the deck the bot plays. */
export function BotSetupDialog({ open, busy = false, onClose, onStart }: BotSetupDialogProps) {
  const decks = useMemo(() => listAiOpponentDecks(), []);
  const [difficulty, setDifficulty] = useState<BotDifficulty>("low");
  const [deckId, setDeckId] = useState<string>(RANDOM_BOT_DECK);

  useEffect(() => {
    if (open) setDeckId((current) => current || RANDOM_BOT_DECK);
  }, [open]);

  const groups: { label: string; decks: AiOpponentDeck[] }[] = [
    {
      label: tx("sim.botDeckMeta", "Top meta decks"),
      decks: decks.filter((deck) => deck.group === "meta"),
    },
    {
      label: tx("sim.botDeckProvingGrounds", "Proving Grounds"),
      decks: decks.filter((deck) => deck.group === "proving-grounds"),
    },
  ];
  const selected = deckId === RANDOM_BOT_DECK ? null : decks.find((deck) => deck.id === deckId);

  const start = () => {
    const deck = resolveBotDeck(decks, deckId);
    if (deck) onStart({ difficulty, deck });
  };

  return (
    <Modal open={open} onClose={onClose} contentClassName="w-full max-w-lg">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tx("sim.botSetupTitle", "Practice vs Bot")}
        data-bot-setup-dialog="true"
        className="relative z-1 grid w-full gap-5 border border-[rgba(148,163,184,0.28)] bg-[linear-gradient(180deg,rgba(11,18,29,0.98),rgba(7,12,22,0.98))] p-5 shadow-[0_30px_70px_rgba(0,0,0,0.36)]"
      >
        <div>
          <h2 className="m-0 text-[1.3rem] leading-none font-semibold">
            {tx("sim.botSetupTitle", "Practice vs Bot")}
          </h2>
          <p className="mt-2 mb-0 text-[0.82rem] text-text-soft">
            {tx("sim.botSetupSubtitle", "Choose how the bot plays and which deck it brings.")}
          </p>
        </div>

        <fieldset className="m-0 grid gap-2 border-0 p-0">
          <legend className="mb-2 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-[#e7c98b]">
            {tx("sim.botDifficulty", "Difficulty")}
          </legend>
          <div className="grid grid-cols-4 gap-1" role="radiogroup">
            {DIFFICULTIES.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={difficulty === option.id}
                data-bot-difficulty={option.id}
                className={`${segmentedButton} ${difficulty === option.id ? segmentedActive : segmentedInactive}`}
                onClick={() => setDifficulty(option.id)}
              >
                {tx(option.label, option.fallback)}
              </button>
            ))}
          </div>
          <p className="m-0 text-[0.76rem] text-text-dim" data-bot-difficulty-hint="true">
            {difficultyHint(difficulty)}
          </p>
        </fieldset>

        <label className="grid gap-2">
          <span className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-[#e7c98b]">
            {tx("sim.botOpponentDeck", "Opponent deck")}
          </span>
          <select
            value={deckId}
            data-bot-deck-select="true"
            onChange={(event) => setDeckId(event.target.value)}
            className="h-11 w-full border border-[rgba(132,150,184,0.36)] bg-[rgba(10,16,26,0.9)] px-3 text-[0.88rem] text-[#eaf7ff]"
          >
            <option value={RANDOM_BOT_DECK}>{tx("sim.botDeckRandomPick", "Random deck")}</option>
            {groups.map((group) =>
              group.decks.length > 0 ? (
                <optgroup key={group.label} label={group.label}>
                  {group.decks.map((deck) => (
                    <option key={deck.id} value={deck.id}>
                      {deck.name}
                    </option>
                  ))}
                </optgroup>
              ) : null,
            )}
          </select>
          {selected ? (
            <span className="text-[0.74rem] text-text-dim">
              {selected.legend} · {selected.sourceNote}
            </span>
          ) : null}
        </label>

        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={neutralButton} onClick={onClose}>
            {tx("sim.cancel", "Cancel")}
          </button>
          <button
            type="button"
            className={goldActionButton}
            disabled={busy || decks.length === 0}
            aria-busy={busy}
            data-bot-start="true"
            onClick={start}
          >
            {tx("sim.startBotMatch", "Start match")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
