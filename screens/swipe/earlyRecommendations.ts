import { canonicalLibraryId, YVHS_LIBRARY_ID } from "../../lib/libraryIdMigration.js";

const MIN_RATINGS = 4;
const CONSECUTIVE_SKIPS = 12;

export function shouldOfferEarlyRecommendations(
  libraryId: string | undefined,
  likes: number,
  ratings: number,
  history: readonly { direction: "like" | "dislike" | "skip" }[],
): boolean {
  if (canonicalLibraryId(libraryId) !== YVHS_LIBRARY_ID || likes < 1 || ratings < MIN_RATINGS) return false;

  return history.length >= CONSECUTIVE_SKIPS
    && history.slice(-CONSECUTIVE_SKIPS).every(({ direction }) => direction === "skip");
}
