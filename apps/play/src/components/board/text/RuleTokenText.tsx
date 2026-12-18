"use client";

import { Fragment, useMemo } from "react";

import { RuleRef } from "./RuleRef";

const RULE_TOKEN = /\[\[rule:([0-9]{2,3}(?:\.[0-9a-z]+)*)\]\]/giu;

type Part = { kind: "text"; value: string } | { kind: "rule"; ruleId: string };

/** Split plain text into literal runs and `[[rule:id]]` citations (pure). */
export function splitRuleTokens(text: string): Part[] {
  const parts: Part[] = [];
  let cursor = 0;
  for (const match of text.matchAll(new RegExp(RULE_TOKEN.source, "giu"))) {
    const start = match.index ?? 0;
    if (start > cursor) parts.push({ kind: "text", value: text.slice(cursor, start) });
    parts.push({ kind: "rule", ruleId: (match[1] ?? "").toLowerCase() });
    cursor = start + match[0].length;
  }
  if (cursor < text.length) parts.push({ kind: "text", value: text.slice(cursor) });
  return parts;
}

/** Plain log/notice text with any `[[rule:id]]` token rendered as an inline `RuleRef`. */
export function RuleTokenText({ text }: { text: string }) {
  const parts = useMemo(() => splitRuleTokens(text), [text]);
  return (
    <>
      {parts.map((part, index) =>
        part.kind === "rule" ? (
          <RuleRef key={`rule-${index}`} ruleId={part.ruleId} />
        ) : (
          <Fragment key={`text-${index}`}>{part.value}</Fragment>
        ),
      )}
    </>
  );
}
