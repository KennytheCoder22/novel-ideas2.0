import type { SwipeDeckCard } from "../../data/swipeDecks/types";

type Swipe = { card: SwipeDeckCard; direction: "like" | "dislike" | "skip" };

const DISCOVERY_THEMES = ["theme:space", "theme:invention"] as const;
const RELATED_LIKE_TAGS = new Set<string>([...DISCOVERY_THEMES, "theme:building", "genre:science"]);

export function selectK2DiscoveryCard(
  remainingCards: readonly SwipeDeckCard[],
  history: readonly Swipe[],
): SwipeDeckCard | null {
  if (history.length < 4) return null;

  const shownThemes = new Set(history.flatMap(({ card }) => card.tags ?? []));
  const missingThemes = DISCOVERY_THEMES.filter(theme => !shownThemes.has(theme));
  if (missingThemes.length === 0) return null;

  const lastCard = history[history.length - 1].card;
  if (DISCOVERY_THEMES.some(theme => lastCard.tags?.includes(theme))) return null;

  const likes = history.filter(({ direction }) => direction === "like");
  const relatedLike = likes.some(({ card }) => card.tags?.some(tag => RELATED_LIKE_TAGS.has(tag)));
  const recentSkips = history.slice(-4).filter(({ direction }) => direction === "skip").length;
  // Readers who are finding plenty to Like only get a discovery after showing related interest.
  // When readers are mostly skipping, offer a missing topic while they are still finding their first Likes.
  if (!relatedLike && (likes.length >= 2 || recentSkips < 3)) return null;

  // The remaining cards are already shuffled and filtered by enabled media.
  return remainingCards.find(card => missingThemes.some(theme => card.tags?.includes(theme))) ?? null;
}
