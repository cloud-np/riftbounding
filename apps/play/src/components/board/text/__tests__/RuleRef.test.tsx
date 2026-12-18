/**
 * Inline Core Rules citations: `RuleRef` renders the short excerpt + small number + `/rules#id`
 * link (new tab), an unknown id still shows the number + link, and `[[rule:id]]` tokens are
 * parsed by `RulesText` and the log token renderer.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RuleRef } from "../RuleRef";
import { RuleTokenText, splitRuleTokens } from "../RuleTokenText";
import { RulesText } from "../RulesText";
import { parseRulesText, rulesSegmentsToPlain } from "../rules-tokens";

describe("RuleRef", () => {
  it("renders the excerpt, small number and a new-tab rule link", () => {
    const html = renderToStaticMarkup(<RuleRef ruleId="811.1.b" />);
    expect(html).toContain('data-rule-ref="811.1.b"');
    expect(html).toContain('data-rule-ref-known="true"');
    expect(html).toContain("data-rule-ref-excerpt");
    expect(html).toContain("It is functionally short for");
    expect(html).toMatch(/data-rule-ref-number="true"[^>]*>811\.1\.b</u);
    expect(html).toContain('href="/rules#811.1.b"');
    expect(html).toContain('target="_blank"');
    expect(html).not.toContain("[[rule:");
  });

  it("shows the number and link for an unknown id", () => {
    const html = renderToStaticMarkup(<RuleRef ruleId="999.999" />);
    expect(html).toContain('data-rule-ref="999.999"');
    expect(html).toContain('data-rule-ref-known="false"');
    expect(html).toContain("Rule 999.999");
    expect(html).toContain('href="/rules#999.999"');
    expect(html).toContain('target="_blank"');
  });

  it("can hide the excerpt when the surface already shows the rule text", () => {
    const html = renderToStaticMarkup(<RuleRef ruleId="312" showExcerpt={false} />);
    expect(html).not.toContain("data-rule-ref-excerpt");
    expect(html).toMatch(/data-rule-ref-number="true"[^>]*>312</u);
  });
});

describe("[[rule:id]] tokens", () => {
  it("parses citations into rule segments and renders RuleRef", () => {
    const segments = parseRulesText("Before [[rule:312]] after.");
    expect(segments[1]).toEqual({ kind: "rule", ruleId: "312" });
    expect(rulesSegmentsToPlain(segments)).toBe(
      "Before At any given time, up to one player has Priority (rule 312) after.",
    );
    const html = renderToStaticMarkup(<RulesText text="Before [[rule:312]] after." />);
    expect(html).toContain('data-rule-ref="312"');
    expect(html).not.toContain("[[rule:");
  });

  it("splits tokens in plain log text", () => {
    expect(splitRuleTokens("See [[rule:467.2.c.3]].")).toEqual([
      { kind: "text", value: "See " },
      { kind: "rule", ruleId: "467.2.c.3" },
      { kind: "text", value: "." },
    ]);
    const html = renderToStaticMarkup(<RuleTokenText text="See [[rule:467.2.c.3]]." />);
    expect(html).toContain('data-rule-ref="467.2.c.3"');
    expect(html).not.toContain("[[rule:");
  });
});
