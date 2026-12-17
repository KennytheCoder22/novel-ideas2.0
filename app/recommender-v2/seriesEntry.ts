import type { NormalizedCandidate, ScoredCandidate, TasteProfile } from "./types";

const NUMBER = String.raw`(?:[1-9]\d?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)`;
const VOLUME = new RegExp(String.raw`\b(?:book|volume|vol\.?)\s+(${NUMBER})\b`, "i");
const RANGE = new RegExp(String.raw`\b(?:books|volumes)\s+(${NUMBER})\s*(?:through|to|and|[,&–—-])\s*${NUMBER}\b`, "i");
const STANDALONE = /\b(?:can be read (?:as a stand[ -]?alone|independently|(?:as a series or )?in any order)|stand[ -]?alone (?:novel|story|adventure)|prequel to)\b/i;
const FIRST = /\b(?:first (?:book|novel|volume) (?:of|in)|series opener|first in (?:a|the) (?:new )?series)\b/i;

function later(n: string): boolean {
  return !/^(?:one|1)$/i.test(n);
}

// Treat placement as an entry cost, never as evidence of reader taste.
// Use edition fields only. Lists of other titles and review blurbs are not numbering.
export function seriesEntryReason(candidate: NormalizedCandidate, profile: TasteProfile): string | undefined {
  if (candidate.source !== "googleBooks" || profile.ageBand === "kids") return;
  const raw = candidate.raw as { volumeInfo?: { description?: string; seriesInfo?: { bookDisplayNumber?: string } } } | undefined;
  const volume = raw?.volumeInfo;
  const heading = [candidate.title, candidate.subtitle].join(" ");
  const synopsis = String(volume?.description ?? candidate.description ?? "")
    .replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").split(/\b(?:keywords|also by|other books in the series|series order)\s*:/i)[0];
  if (STANDALONE.test(heading + " " + synopsis)) return;

  const marked = VOLUME.exec(heading) ?? /(?:^|[\s(])#([1-9]\d?)\b(?!\s+(?:new york times|bestsell|best sell))/i.exec(heading);
  const number = String(volume?.seriesInfo?.bookDisplayNumber ?? "");
  if (number === "1" || (marked && !later(marked[1])) || FIRST.test(synopsis)) return;
  const range = RANGE.exec(heading) ?? RANGE.exec(synopsis);
  if (range) return later(range[1]) ? "bundle_starts_late" : undefined;
  if (marked || /^(?:[2-9]|[1-9]\d)$/.test(number)) return "numbered_continuation";

  const position = VOLUME.exec(synopsis);
  if (position && later(position[1]) && /^(?: in | of |: )/i.test(synopsis.slice(position.index + position[0].length))) {
    return "publisher_volume";
  }
  if (/(?:^|\b(?:this|the|a|an) (?:[\w-]+ ){0,2})(?:sequel|follow-up) to\b|\b(?:saga|story|series) begun in [^.!?]{2,100} continues\b/i.test(synopsis)) {
    return "explicit_continuation";
  }
}

// One ordinary genre match can offset the cost. Keep the original score
// for admission, safety and fallback thresholds, including sparse pools.
export function seriesRankingScore(candidate: ScoredCandidate): number {
  return candidate.score - (candidate.diagnostics?.seriesEntryReason ? 3 : 0);
}
