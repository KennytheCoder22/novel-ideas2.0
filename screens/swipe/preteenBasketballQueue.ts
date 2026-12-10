import { cardCategoryFromTags } from "../../data/swipeDecks/cardMetadata";
import type { SwipeDeckCard } from "../../data/swipeDecks/types";

type Swipe = { card: SwipeDeckCard; direction: "like" | "dislike" | "skip" };

function isBasketball(card: SwipeDeckCard): boolean {
  return card.tags?.includes("theme:basketball") ?? false;
}

export function selectPreteenBasketballCard(
  remainingCards: readonly SwipeDeckCard[],
  history: readonly Swipe[],
): SwipeDeckCard | null {
  if (history.length < 4) return null;

  const basketballHistory = history.filter(({ card }) => isBasketball(card));
  const available = remainingCards.filter(isBasketball);
  if (basketballHistory.length === 0) {
    // Start with a recognizable screen title when the reader has enabled that medium.
    return available.find(card => cardCategoryFromTags(card) !== "books") ?? available[0] ?? null;
  }

  if (basketballHistory.length !== 1 || basketballHistory[0].direction !== "like"
    || history.slice(-2).some(({ card }) => isBasketball(card))) return null;

  const previousMedium = cardCategoryFromTags(basketballHistory[0].card);
  return available.find(card => cardCategoryFromTags(card) !== previousMedium) ?? null;
}
