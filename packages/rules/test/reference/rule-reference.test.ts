/**
 * Compact rule-reference lookup (`@rift/rules/reference`) — the client-safe index behind the
 * in-game `RuleRef`: known ids, short excerpt, section title, link, unknown-id fallback, and the
 * lazy full-text module used by the tooltip / `/rules` page.
 */
import { describe, expect, it } from "vitest";

import corpus from "../../corpus/rules.json" with { type: "json" };
import {
  CORE_RULES_HUB_URL,
  CORE_RULES_UPDATED,
  hasRule,
  lookupRuleReference,
  ruleExcerpt,
  ruleHref,
  rulePlainText,
  ruleSectionTitle,
} from "../../src/reference";
import {
  allExamples,
  allRules,
  getRule,
  getRuleExamples,
  getRuleText,
} from "../../src/reference/full";

describe("rule reference lookup", () => {
  it("returns the section title, excerpt and in-app link for a known id", () => {
    const reference = lookupRuleReference("811.1.b");
    expect(reference).toMatchObject({ id: "811.1.b", section: "Hidden" });
    expect(reference?.excerpt).toContain("It is functionally short for");
    expect(reference?.excerpt.length).toBeLessThanOrEqual(140);
    expect(ruleHref("811.1.b")).toBe("/rules#811.1.b");
    expect(ruleHref("467.2.c.3")).toBe("/rules#467.2.c.3");
  });

  it("keeps every excerpt to one short sentence (≤140 chars)", () => {
    const missing = allRules().filter((rule) => lookupRuleReference(rule.id) === null);
    expect(missing).toEqual([]);
    const staleSections = allRules().filter(
      (rule) => lookupRuleReference(rule.id)?.section !== rule.heading,
    );
    expect(staleSections).toEqual([]);
    const tooLong = allRules()
      .map((rule) => ({ id: rule.id, excerpt: ruleExcerpt(rule.id) ?? "" }))
      .filter((entry) => entry.excerpt.length > 140);
    expect(tooLong).toEqual([]);
    expect(ruleExcerpt("312")).toBe("At any given time, up to one player has Priority");
    expect(ruleSectionTitle("467.2.c.3")).toBe("Step 2: The Combat Damage Step");
  });

  it("falls back to the number for an unknown id", () => {
    expect(lookupRuleReference("999.999")).toBeNull();
    expect(ruleExcerpt("999.999")).toBeNull();
    expect(ruleSectionTitle("999.999")).toBeNull();
    expect(rulePlainText("999.999")).toBe("Rule 999.999");
    expect(rulePlainText("312")).toBe(
      "At any given time, up to one player has Priority (rule 312)",
    );
    expect(hasRule("312")).toBe(true);
    expect(hasRule("999.999")).toBe(false);
  });

  it("references the committed edition and the official hub", () => {
    expect(CORE_RULES_UPDATED).toBe("2026-10-09");
    expect(CORE_RULES_HUB_URL).toBe("https://playriftbound.com/en-us/rules-hub");
  });

  it("serves the full rule text and examples from the lazy corpus module", () => {
    expect(getRuleText("811.1.b")).toContain("While this card is in your hand");
    expect(getRuleText("999.999")).toBeNull();
    expect(getRule("467.2.c.3")?.depth).toBe(4);
    expect(getRuleExamples("467.2.c.3")).toHaveLength(1);
    expect(allRules()).toHaveLength(corpus.length);
    expect(allExamples().length).toBeGreaterThanOrEqual(300);
  });
});
