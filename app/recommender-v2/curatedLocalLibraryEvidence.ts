import { namedLibraryScope } from "../../lib/libraryAgeBandDesignation";
import type { AgeBandV2, NormalizedCandidate } from "./types";

// In-process provenance from verified imported records, never serialized provider flags.
const records = new WeakMap<object, { libraryId: string; ageBand: AgeBandV2; sourceId: string; title: string }>();

export function markCuratedLocalLibraryRecord<T extends object>(raw: T, libraryId: string, ageBand: AgeBandV2, sourceId: string, title: string): T {
  const scope = namedLibraryScope(libraryId);
  if (scope && sourceId.trim() && title.trim()) records.set(raw, { libraryId: scope, ageBand, sourceId: sourceId.trim(), title: title.trim() });
  return raw;
}

export function isCuratedLocalLibraryCandidate(candidate: Pick<NormalizedCandidate, "source" | "raw" | "sourceId" | "title">, scope: unknown, ageBand: AgeBandV2): boolean {
  if (candidate.source !== "localLibrary" || !candidate.raw || typeof candidate.raw !== "object") return false;
  const evidence = records.get(candidate.raw);
  return Boolean(evidence && evidence.libraryId === namedLibraryScope(scope)
    && evidence.ageBand === ageBand && evidence.sourceId === candidate.sourceId && evidence.title === candidate.title);
}
