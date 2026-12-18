/**
 * "Recycle one of your runes" on the board (strict rules): the eligible Rune Area runes are
 * lifted + ringed, the banner says what to do, and clicking one sends the normal prompt gesture
 * that the engine translates to `rules_choose`.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { applyGameAction } from "@rift/engine";
import { redactRoomForViewer } from "@rift/sync";

import { BoardInteractionProvider } from "@/components/board/interaction";
import { GameBoardView } from "@/components/board/layout/GameBoardView";

import { place } from "../../../../../../../packages/rules/test/rules/effects/helpers";
import { resolveAll } from "../../../../../../../packages/rules/test/cards/ogn-o-z/helpers";
import { scenario } from "../../../../../../../packages/rules/test/scenarios/dsl";

const noop = () => undefined;

function sigilPromptRoom() {
  const s = scenario({
    battlefields: { p1: "Sigil of the Storm" },
    p1: { runes: ["Calm Rune", "Chaos Rune"] },
  });
  place(s, "p1", "Caitlyn, Patrolling", "base");
  s.as("p1").move("Caitlyn, Patrolling", "battlefieldA").expectOk();
  resolveAll(s);
  return s;
}

function humanView(room: ReturnType<typeof sigilPromptRoom>["room"]) {
  return redactRoomForViewer(room, {
    playerId: "p1",
    viewerRole: "player",
    controlledPlayerIds: ["p1"],
  });
}

function renderBoard(room: ReturnType<typeof sigilPromptRoom>["room"]): string {
  const props = {
    state: room,
    viewerId: "p1",
    controlledPlayerIds: ["p1"],
    dispatch: noop,
    mode: "multiplayer" as const,
  };
  return renderToStaticMarkup(
    createElement(BoardInteractionProvider, {
      ...props,
      children: createElement(GameBoardView, {
        state: room,
        viewerId: "p1",
        layoutHints: {
          showScoreTrack: true,
          connectedPlayerIds: ["p1", "p2"],
          battlefields: {
            own: { zone: "battlefieldA", name: "Sigil of the Storm" },
            opponent: { zone: "battlefieldB", name: "Mountain Pass" },
          },
        },
        slots: {},
      }),
    }),
  );
}

describe("recycle-rune choice on the strict board", () => {
  it("renders the rune banner and raises every eligible rune", () => {
    const s = sigilPromptRoom();
    const prompt = s.room.rules?.prompt;
    expect(prompt?.kind).toBe("choose-card");
    expect(prompt?.promptKey).toBe("rules.prompt.chooseRuneToRecycle");
    const runes = s.room.players[0]!.board!.runeArea.map((rune) => rune.id);
    expect(prompt?.options?.map((option) => option.id).sort()).toEqual([...runes].sort());

    const html = renderBoard(humanView(s.room));
    expect(html).toContain('data-testid="strict-prompt-banner"');
    expect(html).toContain("Choose a rune to recycle");
    expect((html.match(/data-strict-prompt-rune="true"/gu) ?? []).length).toBe(runes.length);
    for (const id of runes) {
      expect(html).toMatch(
        new RegExp(`data-card-id="${id}"[^>]*data-strict-prompt-rune="true"`, "u"),
      );
    }
  });

  it("answers the prompt with the clicked rune and clears the selection state", () => {
    const s = sigilPromptRoom();
    const chosen = s.room.rules!.prompt!.options![0]!.id;
    const result = applyGameAction(
      s.room,
      "p1",
      {
        type: "toggle_exhausted",
        zone: "runeArea",
        cardId: chosen,
        expectedExhausted: false,
      },
      { now: 1_760_000_000_000, rng: () => 0.5, mode: "multiplayer" },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.rules?.prompt).toBeNull();
    const board = result.state.players[0]!.board!;
    expect(board.runeArea.map((rune) => rune.id)).not.toContain(chosen);
    expect(board.runeDeck.some((rune) => rune.id === chosen)).toBe(true);

    const html = renderBoard(humanView(result.state));
    expect(html).not.toContain('data-strict-prompt-rune="true"');
  });
});
