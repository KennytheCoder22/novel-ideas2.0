import { cardCategoryFromTags, cardIdentityKey, type SwipeCardCategory } from "../../data/swipeDecks/cardMetadata";
import type { SwipeDeckCard } from "../../data/swipeDecks/types";

// Unlock once per history. A rating after a long run of Skips shouldn't
// take the reader's way of finding the next familiar title away.
export function canFindFamiliarCard(history: readonly { direction: "like" | "dislike" | "skip" }[]): boolean {
  let skips = 0;
  for (let i = 0; i < history.length; i++) {
    if (history[i].direction === "skip") skips++;
    if (i >= 8 && history[i - 8].direction === "skip") skips--;
    if (skips >= 7) return true;
  }
  return false;
}

export const mediaLabels: Record<SwipeCardCategory, string> = {
  books: "Books", movies: "Movies", tv: "TV", games: "Games",
  albums: "Music", youtube: "Videos", anime: "Anime", podcasts: "Podcasts",
};

function searchable(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\p{L}]/gu, "");
}

// Only the session's already-filtered remaining cards are eligible. Never
// search an external catalog, reroll the shuffle or generate a swipe here.
export function familiarChoices(remaining: readonly SwipeDeckCard[], current: SwipeDeckCard) {
  const currentKey = cardIdentityKey(current);
  return remaining.filter(card => card.title?.trim() && cardIdentityKey(card) !== currentKey)
    .map(card => ({
      card, medium: cardCategoryFromTags(card),
      search: searchable(card.title || ""),
    }));
}

export function filterChoices(choices: ReturnType<typeof familiarChoices>, query: string, medium?: SwipeCardCategory) {
  const term = searchable(query);
  return choices.filter(choice => (!medium || choice.medium === medium) && choice.search.includes(term));
}
