import type { CorpusExample, CorpusRule } from "@rift/rules/reference/full";
import {
  CORE_RULES_EFFECTIVE,
  CORE_RULES_HUB_URL,
  CORE_RULES_UPDATED,
} from "@rift/rules/reference";

import { RulesText } from "@/components/board/text/RulesText";

export interface RulesPageContentProps {
  rules: readonly CorpusRule[];
  examples?: readonly CorpusExample[];
}

/** Text containing a game icon token is rendered by `RulesText`; plain prose stays server-side. */
function Body({ text }: { text: string }) {
  return /\[[^\]]+\]/u.test(text) ? <RulesText text={text} /> : <>{text}</>;
}

const HIGHLIGHT_CSS = `
  [data-rule-entry] { scroll-margin-top: 1.5rem; }
  [data-rule-entry]:target {
    border-color: rgba(240, 212, 138, 0.72) !important;
    background: linear-gradient(90deg, rgba(240, 212, 138, 0.14), rgba(240, 212, 138, 0.035)) !important;
    box-shadow: inset 3px 0 0 rgba(240, 212, 138, 0.72);
  }
  [data-rule-entry]:target [data-rule-number] { color: #f0d48a; }
`;

/**
 * The in-app Core Rules reference. Every corpus entry (section headings included) carries
 * `id="<rule id>"`, so `/rules#811.1.b` scrolls to and highlights the cited rule via `:target`.
 */
export function RulesPageContent({ rules, examples = [] }: RulesPageContentProps) {
  const examplesByRule = new Map<string, CorpusExample[]>();
  for (const example of examples) {
    const list = examplesByRule.get(example.rule);
    if (list) list.push(example);
    else examplesByRule.set(example.rule, [example]);
  }
  const exampleCount = examples.length;

  return (
    <main
      className="mx-auto min-h-dvh w-full max-w-4xl px-5 py-10 text-[#dfe8f5] sm:px-8"
      data-rules-page="true"
    >
      <style>{HIGHLIGHT_CSS}</style>
      <header className="mb-10 border-b border-[rgba(200,170,110,0.28)] pb-6">
        <p className="m-0 text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-[#c8aa6e]">
          Rift Atlas · Reference
        </p>
        <h1 className="mt-2 mb-0 font-serif text-[2.2rem] leading-tight text-[#f0d48a]">
          Riftbound Core Rules
        </h1>
        <p className="mt-3 mb-0 max-w-3xl text-sm leading-[1.55] text-[#a9b8cc]">
          Source: Riftbound Core Rules, last updated{" "}
          <strong className="font-semibold text-[#e6edf7]">{CORE_RULES_UPDATED}</strong> (effective{" "}
          {CORE_RULES_EFFECTIVE}). This is an unofficial reference; the official document is
          authoritative.
        </p>
        <p className="mt-3 mb-0 text-sm leading-[1.55] text-[#a9b8cc]">
          <a
            className="font-semibold text-[#f0d48a] underline decoration-[rgba(240,212,138,0.45)] underline-offset-2 hover:text-[#fff2c9]"
            href={CORE_RULES_HUB_URL}
            target="_blank"
            rel="noreferrer"
          >
            Official Riftbound rules hub ↗
          </a>
        </p>
        <p className="mt-2 mb-0 text-[0.72rem] text-[#7f91a8]" data-rules-counts="true">
          {rules.length} numbered entries · {exampleCount} examples
        </p>
      </header>

      <article className="grid gap-1">
        {rules.map((rule) => {
          const heading = rule.text === rule.heading;
          const attached = examplesByRule.get(rule.id) ?? [];
          if (heading) {
            return (
              <section
                key={rule.id}
                id={rule.id}
                data-rule-entry={rule.id}
                data-rule-heading="true"
                className="mt-7 scroll-mt-6 rounded-[0.3rem] border border-transparent px-2 py-1.5"
              >
                <h2 className="m-0 font-serif text-xl leading-snug text-[#f0d48a]">
                  <a
                    href={`#${encodeURIComponent(rule.id)}`}
                    className="text-inherit no-underline hover:underline"
                  >
                    <span
                      className="mr-2 text-[0.72rem] font-sans font-semibold tabular-nums text-[#8fa4bf]"
                      data-rule-number="true"
                    >
                      {rule.id}
                    </span>
                    {rule.heading}
                  </a>
                </h2>
              </section>
            );
          }
          return (
            <section
              key={rule.id}
              id={rule.id}
              data-rule-entry={rule.id}
              data-rule-depth={rule.depth}
              className="scroll-mt-6 rounded-[0.3rem] border border-transparent px-2 py-1.5 transition-colors hover:bg-[rgba(255,255,255,0.025)]"
              style={{ paddingLeft: `${0.5 + (rule.depth - 1) * 0.7}rem` }}
            >
              <div className="flex items-baseline gap-3">
                <a
                  href={`#${encodeURIComponent(rule.id)}`}
                  data-rule-number="true"
                  className="shrink-0 text-[0.72rem] font-semibold tabular-nums text-[#8fa4bf] no-underline hover:text-[#f0d48a]"
                >
                  {rule.id}
                </a>
                <p className="m-0 min-w-0 text-sm leading-[1.6] text-[#dbe5f2]">
                  <Body text={rule.text} />
                </p>
              </div>
              {attached.length > 0 ? (
                <div className="mt-1.5 ml-[calc(0.72rem+1rem)] grid gap-1 border-l border-[rgba(200,170,110,0.22)] pl-3">
                  {attached.map((example) => (
                    <p
                      key={example.index}
                      data-rule-example={example.index}
                      className="m-0 text-[0.78rem] leading-[1.5] text-[#9fb0c6]"
                    >
                      <span className="mr-1 font-semibold text-[#c8aa6e]">Example:</span>
                      <Body text={example.text} />
                    </p>
                  ))}
                </div>
              ) : null}
            </section>
          );
        })}
      </article>
    </main>
  );
}
