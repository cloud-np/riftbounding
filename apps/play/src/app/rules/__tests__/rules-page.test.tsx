/**
 * `/rules` page: an anchor per corpus rule id, source/version note, official rules-hub link and
 * the `:target` highlight used by in-game `/rules#811.1.b` links.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { CorpusRule } from "@rift/rules/reference/full";

import { RulesPageContent } from "../RulesPageContent";

const RULES: CorpusRule[] = [
  {
    id: "000",
    parent: null,
    depth: 1,
    heading: "Golden and Silver Rules",
    text: "Golden and Silver Rules",
    seeAlso: [],
    examples: [],
  },
  {
    id: "312",
    parent: null,
    depth: 1,
    heading: "Priority and Focus",
    text: "At any given time, up to one player has Priority.",
    seeAlso: [],
    examples: [],
  },
  {
    id: "811.1.b",
    parent: "811.1",
    depth: 3,
    heading: "Hidden",
    text: 'It is functionally short for "While this card is in your hand…"',
    seeAlso: [],
    examples: [0],
  },
];

describe("RulesPageContent", () => {
  const html = renderToStaticMarkup(
    <RulesPageContent
      rules={RULES}
      examples={[{ index: 0, rule: "811.1.b", text: "An example passage." }]}
    />,
  );

  it("renders one anchor per rule id, including section headings", () => {
    expect(html).toContain('id="000"');
    expect(html).toContain('id="312"');
    expect(html).toContain('id="811.1.b"');
    expect(html).toContain('data-rule-entry="811.1.b"');
    expect(html).toContain('href="#811.1.b"');
  });

  it("shows the source/version note and the official rules hub", () => {
    expect(html).toContain("Riftbound Core Rules");
    expect(html).toContain("2026-10-09");
    expect(html).toContain("2026-10-16");
    expect(html).toContain("https://playriftbound.com/en-us/rules-hub");
    expect(html).toContain('target="_blank"');
  });

  it("highlights the targeted rule through :target", () => {
    expect(html).toContain("[data-rule-entry]:target");
    expect(html).toContain("data-rule-entry");
  });

  it("keeps the rule text and examples", () => {
    expect(html).toContain("At any given time, up to one player has Priority.");
    expect(html).toContain("An example passage.");
    expect(html).toContain('data-rule-example="0"');
  });
});
