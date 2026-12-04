import type { ScoredCandidate, TasteProfile } from "../../app/recommender-v2/types";

const GENERIC_MATCH = /^(?:book|books|fiction|novels?|stories?|series|young adult(?: fiction)?|juvenile fiction|juvenile literature|middle grade fiction|middle grade|middle grades|preteens?|children|childrens?|kids?|teens?|adults?|k2|36|mshs|indie genre|anime|manga|comic|graphic ?novel|movies?|tv|games?|podcasts?|youtube)$/i;

export function recommendationReason(
  candidate: Pick<ScoredCandidate, "matchedSignals" | "source">,
  profile: Pick<TasteProfile, "genreFamily" | "themes" | "tone" | "characterDynamics">,
): string {
  // The scorer emits other entries, including penalties for disliked material.
  const positiveMatches = new Set(
    candidate.matchedSignals.flatMap((entry) => {
      const value = /^(?:genreFacetMatch|positiveTasteMatch):(.+)$/.exec(entry)?.[1];
      return value ? [value] : [];
    }),
  );

  for (const signal of [...profile.genreFamily, ...profile.themes, ...profile.tone, ...profile.characterDynamics]) {
    if (signal.weight <= 0 || !positiveMatches.has(signal.value) || GENERIC_MATCH.test(signal.value)) continue;
    const likedTitle = signal.evidence.find((entry) => entry.startsWith("like:") && entry.slice(5).trim())?.slice(5).trim();
    if (likedTitle) {
      return `This book matched “${signal.value},” which was part of your Like for “${likedTitle}.”`;
    }
  }

  return candidate.source === "localLibrary"
    ? "This is a general suggestion from your library’s catalog."
    : "This is a general suggestion from your age group’s book results.";
}
