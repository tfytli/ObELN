import { ExperimentItem } from "../types";

export interface ExperimentMatchResult {
  matched: boolean;
  snippet: string;
}

export interface HighlightSegment {
  text: string;
  match: boolean;
}

/**
 * Split a search query into normalized lowercase terms (whitespace-delimited AND search).
 */
export function parseSearchTerms(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Convert raw Markdown body (frontmatter already removed) into clean searchable plain text
 * suitable for both full-text matching and readable context snippets.
 */
export function stripMarkdownForSearch(body: string): string {
  if (!body) return "";
  return body
    // Remove HTML comments (e.g. template placeholders) so they don't pollute search hits
    .replace(/<!--[\s\S]*?-->/g, " ")
    // Remove Markdown table alignment rows like | :--- | :--- |
    .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/gm, " ")
    // Unwrap wiki-links: [[target|alias]] -> target alias, [[target]] -> target
    .replace(/!\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$1 $2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    // Unwrap standard markdown links [label](url) -> label
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    // Strip heading markers, list bullets, blockquotes, checkboxes
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, "")
    .replace(/^\s*\d+\.\s+\[[ xX]\]\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    // Replace pipe table delimiters with clean separators
    .replace(/\s*\|\s*/g, " · ")
    // Strip emphasis/code markers
    .replace(/[`*_~]+/g, "")
    // Collapse whitespace & redundant separators
    .replace(/\s+/g, " ")
    .replace(/(?:·\s*){2,}/g, "· ")
    .trim();
}

/**
 * Extract a compact excerpt around the first matching term in cleaned body text.
 */
export function extractMatchSnippet(
  cleanBody: string,
  terms: string[],
  maxLength = 84
): string {
  if (!cleanBody || terms.length === 0) return "";
  const lower = cleanBody.toLowerCase();

  let bestIndex = -1;
  let bestTermLen = 0;
  for (const term of terms) {
    const idx = lower.indexOf(term);
    if (idx !== -1 && (bestIndex === -1 || idx < bestIndex)) {
      bestIndex = idx;
      bestTermLen = term.length;
    }
  }
  if (bestIndex === -1) return "";

  const contextBefore = Math.max(18, Math.floor((maxLength - bestTermLen) * 0.35));
  let start = Math.max(0, bestIndex - contextBefore);
  let end = Math.min(cleanBody.length, start + maxLength);
  if (end - start < maxLength && start > 0) {
    start = Math.max(0, end - maxLength);
  }

  let slice = cleanBody.slice(start, end).trim();
  slice = slice.replace(/^·\s*/, "").replace(/\s*·$/, "");
  if (start > 0) slice = `…${slice}`;
  if (end < cleanBody.length) slice = `${slice}…`;
  return slice;
}

/**
 * Match an experiment against a query across both its title/metadata and Markdown body content.
 * Returns a readable body snippet when at least one search term matched inside the body content.
 */
export function matchesExperimentQuery(
  exp: ExperimentItem,
  body: string,
  query: string
): ExperimentMatchResult {
  const terms = parseSearchTerms(query);
  if (terms.length === 0) {
    return { matched: true, snippet: "" };
  }

  const titleAndIdLower = `${exp.id} ${exp.title} ${exp.basename}`.toLowerCase();
  const metaLower = [
    exp.id,
    exp.title,
    exp.basename,
    exp.date,
    exp.project,
    exp.stage,
    exp.status,
    exp.outcome,
    ...exp.equipments,
    ...exp.protocols,
    ...exp.reagents,
    ...exp.samples,
    ...exp.outputSamples,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const cleanBody = stripMarkdownForSearch(body);
  const bodyLower = cleanBody.toLowerCase();

  const bodyOnlyTerms: string[] = [];
  const bodyMatchedTerms: string[] = [];

  for (const term of terms) {
    const inMeta = metaLower.includes(term);
    const inBody = bodyLower.includes(term);
    if (!inMeta && !inBody) {
      return { matched: false, snippet: "" };
    }
    if (inBody) {
      bodyMatchedTerms.push(term);
      if (!titleAndIdLower.includes(term)) {
        bodyOnlyTerms.push(term);
      }
    }
  }

  // Show a body content snippet whenever a term matched outside the title/ID
  const snippetTerms = bodyOnlyTerms.length > 0 ? bodyOnlyTerms : [];
  const snippet =
    snippetTerms.length > 0
      ? extractMatchSnippet(cleanBody, snippetTerms)
      : "";

  return { matched: true, snippet };
}

/**
 * Split text into normal and matched segments for safe DOM highlighting (no innerHTML).
 */
export function splitHighlightSegments(text: string, query: string): HighlightSegment[] {
  const terms = Array.from(new Set(parseSearchTerms(query))).sort((a, b) => b.length - a.length);
  if (!text || terms.length === 0) {
    return [{ text, match: false }];
  }

  const escaped = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`(${escaped.join("|")})`, "gi");
  const parts = text.split(regex);
  const segments: HighlightSegment[] = [];

  for (const part of parts) {
    if (!part) continue;
    const isMatch = terms.includes(part.toLowerCase());
    segments.push({ text: part, match: isMatch });
  }
  return segments;
}
