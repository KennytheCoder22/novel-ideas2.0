import type { SwipeDeckCard } from "../../data/swipeDecks/types";
import { cardCategoryFromTags } from "../../data/swipeDecks/cardMetadata";

type RecentSwipe = { card: SwipeDeckCard; direction: "like" | "dislike" | "skip" };

// Editorial choices drawn from the existing Teen deck, spread across genres and media.
const TEEN_RECOGNITION_TITLES = {
  mystery: [
    "A Good Girl's Guide to Murder", "One of Us Is Lying", "Enola Holmes",
    "Knives Out", "Sherlock", "Wednesday", "Death Note", "Among Us",
  ],
  speculative: [
    "The Hunger Games", "The Maze Runner", "Stranger Things", "Jurassic Park",
    "The Mandalorian", "The Last of Us",
  ],
  fantasy: [
    "Harry Potter and the Sorcerer's Stone", "Percy Jackson and the Olympians",
    "Avatar: The Last Airbender", "The Legend of Zelda: Breath of the Wild", "Nimona",
  ],
  superheroes: [
    "Spider-Man: Into the Spider-Verse", "Spider-Man: Homecoming",
    "The Batman", "Avengers: Endgame", "My Hero Academia",
  ],
  sandbox: ["Minecraft", "Roblox", "Fortnite", "Mario Kart 8 Deluxe", "Animal Crossing: New Horizons"],
  contemporary: ["The Outsiders", "The Hate U Give", "Barbie", "The Office (U.S.)", "The Simpsons"],
  romance: ["Heartstopper", "To All the Boys I've Loved Before", "The Summer I Turned Pretty"],
  sports: ["Cobra Kai", "The Karate Kid", "Haikyu!!", "Rocket League"],
  anime: ["Naruto", "One Piece", "Demon Slayer: Kimetsu no Yaiba", "Pokémon: Indigo League"],
};

const recognitionLaneByTitle = new Map(
  Object.entries(TEEN_RECOGNITION_TITLES).flatMap(([lane, titles]) =>
    titles.map((title) => [title, lane] as const)
  )
);

function titleFamily(card: SwipeDeckCard): string {
  return (card.title ?? "").split(":")[0].toLowerCase();
}

function laneForRecentCard(card: SwipeDeckCard): string {
  return recognitionLaneByTitle.get(card.title ?? "")
    ?? (card.genre ?? "").split("/")[0].trim().toLowerCase();
}

export function selectRecognizableTeenCard(
  remainingCards: readonly SwipeDeckCard[],
  swipeHistory: readonly RecentSwipe[],
): SwipeDeckCard | null {
  const recent = swipeHistory.slice(-5);
  if (recent[recent.length - 1]?.direction === "like"
    || recent.filter(({ direction }) => direction !== "like").length < 4) return null;

  const recentFamilies = new Set(swipeHistory.slice(-8).map(({ card }) => titleFamily(card)));
  const recentLanes = recent.map(({ card }) => laneForRecentCard(card));
  const recentMedia = recent.map(({ card }) => cardCategoryFromTags(card));
  const dislikedLanes = recent.filter(({ direction }) => direction === "dislike")
    .map(({ card }) => laneForRecentCard(card));

  let next: SwipeDeckCard | null = null;
  let bestScore = -Infinity;
  for (const card of remainingCards) {
    const lane = recognitionLaneByTitle.get(card.title ?? "");
    if (!lane || recentFamilies.has(titleFamily(card))) continue;

    const medium = cardCategoryFromTags(card);
    const score = -2 * recentLanes.filter((value) => value === lane).length
      - recentMedia.filter((value) => value === medium).length
      - 2 * dislikedLanes.filter((value) => value === lane).length;
    // The caller's shuffled order supplies the tie-breaker.
    if (score > bestScore) {
      next = card;
      bestScore = score;
    }
  }
  return next;
}
