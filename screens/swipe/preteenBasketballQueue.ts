import { cardCategoryFromTags } from "../../data/swipeDecks/cardMetadata";
import type { SwipeDeckCard } from "../../data/swipeDecks/types";

type Swipe = { card: SwipeDeckCard; direction: "like" | "dislike" | "skip" };

function isBasketball(card: SwipeDeckCard): boolean {
  return card.tags?.includes("theme:basketball") ?? false;
}

function isFeatured(card: SwipeDeckCard): boolean {
  return card.display?.basketballDiscovery === true;
}

export function selectPreteenBasketballCard(
  remainingCards: readonly SwipeDeckCard[],
  history: readonly Swipe[],
): SwipeDeckCard | null {
  if (history.length < 2) return null;

  const basketballHistory = history.filter(({ card }) => isBasketball(card));
  const available = remainingCards.filter(isBasketball);
  if (basketballHistory.length === 0) {
    const featured = available.find(isFeatured);
    if (featured) return featured;
    if (history.length < 4) return null;
    return available.find(card => cardCategoryFromTags(card) !== "books") ?? available[0] ?? null;
  }

  const [first] = basketballHistory;
  if (basketballHistory.length !== 1 || first.direction === "dislike") return null;

  // A Skip may mean the title was unfamiliar. Try one other featured medium
  // after three intervening cards. A Like can follow up sooner with any medium.
  const afterSkip = first.direction === "skip";
  if (history.slice(afterSkip ? -3 : -2).some(({ card }) => isBasketball(card))) return null;
  const previousMedium = cardCategoryFromTags(first.card);
  return available.find(card => cardCategoryFromTags(card) !== previousMedium
    && (!afterSkip || isFeatured(card))) ?? null;
}
