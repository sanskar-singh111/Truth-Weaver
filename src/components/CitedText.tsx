import React from "react";
import { SourceCitation } from "../types/verification";

interface CitedTextProps {
  text?: string | null;
  citations?: SourceCitation[];
}

/**
 * Renders model-written text, turning each source number it cites, like [2] or [1, 4],
 * into a link to that source. A number that matches no source given to the model is left
 * as plain text, so a citation the model made up is not dressed up as a link.
 */
export const CitedText: React.FC<CitedTextProps> = ({ text, citations }) => {
  if (!text) return null;
  if (!citations || citations.length === 0) return <>{text}</>;

  const byNumber = new Map<number, SourceCitation>();
  for (const c of citations) byNumber.set(c.number, c);
  const parts = text.split(/(\[\d+(?:\s*,\s*\d+)*\])/g);

  return (
    <>
      {parts.map((part, i) => {
        if (!/^\[\d+(?:\s*,\s*\d+)*\]$/.test(part)) return <React.Fragment key={i}>{part}</React.Fragment>;
        const numbers = part.slice(1, -1).split(",").map((n) => Number(n.trim()));
        return (
          <span key={i} className="font-mono text-[0.92em] whitespace-nowrap">
            [
            {numbers.map((n, j) => {
              const source = byNumber.get(n);
              return (
                <React.Fragment key={j}>
                  {j > 0 && ", "}
                  {source && source.url ? (
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Source ${n}: ${source.title || source.publisher || source.url}`}
                      className="text-[#3E664C] dark:text-emerald-400 font-semibold hover:underline"
                    >
                      {n}
                    </a>
                  ) : (
                    n
                  )}
                </React.Fragment>
              );
            })}
            ]
          </span>
        );
      })}
    </>
  );
};
