import type { TasteProfile } from "./types";

const FOCUSED_TOPICS = {
  space: {
    signal: /^(?:space|outer space|space exploration|space travel|astronomy|astronauts?|solar system)$/,
    book: /\b(?:outer space|space (?:travel|flight|mission|exploration|station|adventure|science)|astronomy|astronauts?|solar system|spacecraft|spaceships?|rocket ships?|meteor shower|moon landings?|(?:trip|journey|flight) to the moon|(?:explor\w*|visit\w*) (?:mars|(?:other |the )?planets))\b/,
  },
  invention: {
    signal: /^(?:inventions?|inventing|inventors?|engineering|building|construction)$/,
    book: /\b(?:invent(?:s|ed|ing|ions?|ors?)|engineer(?:s|ing)?|(?:build|design)(?:s|ing)? (?:a |an |(?:his|her|their) )?(?:robots?|rockets?|machines?|vehicles?|cars?|bridges?|contraptions?|gadgets?|airplanes?))\b/,
  },
};

type KidsFocusedTopic = keyof typeof FOCUSED_TOPICS;

export function likedKidsFocusedTopics(profile: TasteProfile): KidsFocusedTopic[] {
  if (profile.ageBand !== "kids") return [];
  const likes = [...profile.themes, ...profile.genreFamily].filter(signal => signal.weight > 0
    && signal.evidence.some(evidence => evidence.startsWith("like:")));
  return (Object.keys(FOCUSED_TOPICS) as KidsFocusedTopic[]).filter(topic => {
    const pattern = FOCUSED_TOPICS[topic].signal;
    return likes.some(signal => pattern.test(signal.value))
      && !profile.avoidSignals.some(signal => signal.weight < 0 && pattern.test(signal.value));
  });
}

export function kidsBookMatchesFocusedTopic(topic: KidsFocusedTopic, text: string): boolean {
  return FOCUSED_TOPICS[topic].book.test(text.toLowerCase().replace(/[-/]/g, " "));
}
