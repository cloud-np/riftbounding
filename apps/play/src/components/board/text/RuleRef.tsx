"use client";

import { useId, useState, type CSSProperties } from "react";

import {
  CORE_RULES_UPDATED,
  lookupRuleReference,
  ruleHref,
  rulePlainText,
} from "@rift/rules/reference";

export interface RuleRefProps {
  /** Core Rules id, e.g. `"811.1.b"`. */
  ruleId: string;
  /** Extra classes for the inline wrapper (e.g. `normal-case` inside an uppercase badge). */
  className?: string;
  style?: CSSProperties;
  /** `false` renders only the small number (the excerpt is shown elsewhere). */
  showExcerpt?: boolean;
}

let fullCorpus: Promise<typeof import("@rift/rules/reference/full")> | null = null;

function loadFullCorpus(): Promise<typeof import("@rift/rules/reference/full")> {
  fullCorpus ??= import("@rift/rules/reference/full");
  return fullCorpus;
}

/**
 * Inline Core Rules citation: the rule's short excerpt in plain words, its number small and
 * secondary, a link to `/rules#<id>` (new tab from the board) and a hover/focus tooltip with the
 * full rule text. Unknown ids fall back to `Rule <id>` + the same link.
 *
 * The compact excerpt index is bundled eagerly; the full corpus is a separate lazy chunk.
 */
export function RuleRef({ ruleId, className, style, showExcerpt = true }: RuleRefProps) {
  const reference = lookupRuleReference(ruleId);
  const [open, setOpen] = useState(false);
  const [fullText, setFullText] = useState<string | null>(null);
  const tooltipId = useId();
  const plain = rulePlainText(ruleId);

  const reveal = () => {
    setOpen(true);
    if (reference && fullText === null) {
      void loadFullCorpus()
        .then((corpus) => setFullText(corpus.getRuleText(ruleId)))
        .catch(() => setFullText(""));
    }
  };
  const hide = () => setOpen(false);

  return (
    <span
      className={`relative inline align-baseline ${className ?? ""}`.trim()}
      style={style}
      data-rule-ref={ruleId}
      data-rule-ref-known={reference ? "true" : "false"}
      onMouseEnter={reveal}
      onMouseLeave={hide}
      onFocus={reveal}
      onBlur={hide}
    >
      <a
        href={ruleHref(ruleId)}
        target="_blank"
        rel="noreferrer"
        aria-label={`${plain} — opens the Core Rules in a new tab`}
        aria-describedby={open ? tooltipId : undefined}
        className="cursor-help text-inherit underline decoration-dotted decoration-current/45 underline-offset-[0.14rem] transition-colors hover:text-[var(--rb-gold-bright,#f0d48a)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[rgba(240,212,138,0.7)]"
      >
        {reference ? (
          <>
            {showExcerpt ? <span data-rule-ref-excerpt="true">{reference.excerpt}</span> : null}
            <span
              data-rule-ref-number="true"
              className="ml-[0.28em] inline-block align-baseline text-[0.72em] font-medium tabular-nums text-current opacity-60"
            >
              {ruleId}
            </span>
          </>
        ) : (
          <span data-rule-ref-missing="true">Rule {ruleId}</span>
        )}
      </a>
      {open ? (
        <span
          id={tooltipId}
          role="tooltip"
          data-rule-tooltip="true"
          className="pointer-events-auto absolute top-[calc(100%+0.34rem)] left-0 z-[400] block max-h-[min(20rem,60vh)] w-[min(26rem,calc(100vw-2rem))] overflow-y-auto rounded-[0.35rem] border border-[rgba(200,170,110,0.5)] bg-[rgba(9,15,24,0.98)] px-[0.6rem] py-[0.45rem] text-left font-normal normal-case tracking-normal text-[#ece6da] shadow-[0_12px_30px_rgba(0,0,0,0.6)]"
          style={{ fontFamily: "var(--font-ui), system-ui, sans-serif" }}
        >
          <span
            data-rule-tooltip-section="true"
            className="mb-[0.18rem] block text-[0.56rem] font-semibold uppercase tracking-[0.12em] text-[#c8aa6e]"
          >
            {reference?.section ?? "Core Rules"}
          </span>
          {reference ? (
            <span
              data-rule-tooltip-text="true"
              className="block text-[0.72rem] leading-[1.4] whitespace-normal"
            >
              {fullText === null ? (
                <span className="opacity-60">{reference.excerpt}</span>
              ) : (
                fullText
              )}
            </span>
          ) : (
            <span data-rule-tooltip-text="true" className="block text-[0.72rem] leading-[1.4]">
              No text for rule {ruleId} was found in the committed Core Rules corpus.
            </span>
          )}
          <span className="mt-[0.24rem] block text-[0.56rem] text-[#9fb4cf]">
            Core Rules · updated {CORE_RULES_UPDATED} · rule {ruleId}
          </span>
        </span>
      ) : null}
    </span>
  );
}
