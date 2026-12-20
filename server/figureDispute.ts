// Whether a media claim the model rated Contradicted is disputed over its number. The number rule
// (see applyVideoClaimAnswers) keeps a claim from being shown as Contradicted when a source the
// model was given gives the claim's own figure: the figure is then not shown to be false. That
// holds only when the dispute is about the number. A claim can be false for another reason while
// its figure is right, as a quote put to a politician about a real "₦2bn" bust that he never
// said: there the number rule must not undo the Contradicted. A claim is disputed over its
// number when the model's reason for it names a figure, or one of the claim's own sources gives
// a different figure for the same kind of quantity; never when one of them is a fact-check or an
// official denial saying the statement was fabricated or never made.

import { parseNumbers, FIGURE_TOLERANCE, type ParsedNumber } from "./indianNumbers";
import { claimTerms } from "./pageExcerpt";

// Wording that says a statement, quote, headline or document was made up or never made, in
// English and Hindi. A plain "false" or "misleading" is left out: a fact-check of a wrong figure
// says that too.
const FABRICATION_PATTERNS: RegExp[] = [
  /\bfabricated\b/i,
  /\bfake\s+(?:\w+\s+){0,2}(?:quote|quotes|headline|headlines|screenshot|screenshots|statement|statements|news|graphic|graphics|post|posts|tweet|tweets|letter|letters|document|documents|notice|notices|card|cards|article|articles)\b/i,
  /\b(?:never|did\s+not|didn['’]t|does\s+not|doesn['’]t)\s+(?:say|said|make|made|issue|issued|write|wrote|post|posted|tweet|tweeted)\b/i,
  /\bnever\s+made\b/i,
  /\bno\s+such\s+(?:statement|quote|remark|remarks|comment|comments|report|headline|article|notice|letter)\b/i,
  /\b(?:falsely|wrongly)\s+(?:attributed|attributes|attributing|quoted|quotes|quoting)\b/i,
  /\bmisattribut(?:ed|es|ion)\b/i,
  /\bdoctored\b/i,
  /\bdenied\s+(?:saying|making|issuing|writing)\b/i,
  /फर्जी\s*(?:बयान|स्क्रीनशॉट|ख़बर|खबर|पोस्ट|ट्वीट|हेडलाइन|पत्र)/,
  /फ़र्ज़ी\s*(?:बयान|स्क्रीनशॉट|ख़बर|खबर|पोस्ट|ट्वीट|हेडलाइन|पत्र)/,
  /(?:नहीं\s+कहा|ऐसा\s+कोई\s+बयान\s+नहीं)/,
];

/** Whether a source's text says the statement was fabricated or never made (see FABRICATION_PATTERNS). */
export function saysFabricated(text: string): boolean {
  const plain = text.normalize("NFC");
  return FABRICATION_PATTERNS.some((re) => re.test(plain));
}

const isYear = (n: ParsedNumber) => !n.percent && Number.isInteger(n.value) && n.value >= 1900 && n.value <= 2100 && /^\d{4}$/.test(n.text.trim());
// A figure: a percentage, or a number of at least 1,000 that is not a year (as the number rule counts them)
const figures = (text: string) => parseNumbers(text).filter((n) => !isYear(n) && (n.percent || Math.abs(n.value) >= 1000));
// Citation marks such as "[2]" or "[1, 4]" are not figures
const withoutCitations = (text: string) => text.replace(/\[\d+(?:\s*,\s*\d+)*\]/g, " ");

// The content words within CONTEXT_WORDS words of a figure: what it counts
const CONTEXT_WORDS = 5;
function contextOf(text: string, n: ParsedNumber): string[] {
  const before = text.slice(0, n.start).split(/\s+/).filter(Boolean).slice(-CONTEXT_WORDS).join(" ");
  const after = text.slice(n.end).split(/\s+/).filter(Boolean).slice(0, CONTEXT_WORDS).join(" ");
  return claimTerms(`${before} ${after}`);
}

export interface DisputeSource {
  number: number;
  source_type: string;
  text: string;
}

export type FigureDispute = { aboutNumber: true; why: string } | { aboutNumber: false; why: string };

/**
 * Whether a Contradicted claim is disputed over its number (see the top of this file), with why.
 * `sources` are the claim's own sources: those the model cited or listed for it.
 */
export function figureDispute(input: { claim: string; reasoning: string | null; sources: DisputeSource[] }): FigureDispute {
  const denial = input.sources.find((s) => (s.source_type === "fact-checker" || s.source_type === "official") && saysFabricated(s.text));
  if (denial) {
    return { aboutNumber: false, why: `source [${denial.number}], a ${denial.source_type === "official" ? "denial" : "fact-check"}, says the statement was fabricated or never made` };
  }
  const named = figures(withoutCitations(input.reasoning ?? ""))[0];
  if (named) return { aboutNumber: true, why: `the model's reason names the figure ${named.text}` };
  for (const c of figures(input.claim)) {
    const context = contextOf(input.claim, c);
    if (context.length === 0) continue;
    for (const s of input.sources) {
      for (const f of figures(s.text)) {
        if (f.percent !== c.percent) continue;
        if (Math.abs(f.value - c.value) <= FIGURE_TOLERANCE * Math.max(Math.abs(f.value), Math.abs(c.value))) continue;
        if (contextOf(s.text, f).some((w) => context.includes(w))) {
          return { aboutNumber: true, why: `source [${s.number}] gives ${f.text} for the claim's ${c.text}` };
        }
      }
    }
  }
  return { aboutNumber: false, why: "neither the model's reason nor the claim's own sources dispute its figure" };
}
