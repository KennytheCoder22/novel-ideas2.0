import type { ScoredCandidate, SwipeSignalV2, WeightedSignalV2 } from "./types";
import { seriesRankingScore } from "./seriesEntry";

// A card can express one idea in several fields. Keep those aliases together.
// Require a story event or relationship in the synopsis, not just a genre label.
const interests = [
  {
    key: "investigation",
    traits: ["investigation", "case_solving", "whodunit", "mystery_unfolding", "eccentric_detective", "broken_detective"],
    premise: /\b(?:investigat(?:e|es|ing|ion)|hunt for (?:a|the) killer|unmask (?:a|the) killer|(?:follow|follows|piece together|search for) (?:the )?clues|list of suspects|solve (?:a |the |this )?(?:murder|crime|case|mystery))\b/i,
  },
  {
    key: "teamwork",
    traits: ["team_formation", "team_building", "team_growth", "team_up", "unlikely_allies", "found_family_team", "found_family_crew", "loyal_crew", "loyal_friend_group"],
    premise: /\b(?:unlikely (?:allies|friends|team)|band together|join(?:s|ing)? forces|team(?:s|ing)? up|work together|ragtag (?:crew|team|band)|found family|group of friends|group of [\w ]{2,30} are recruited)\b/i,
  },
  {
    key: "quest",
    traits: ["quest_journey", "quest_structure", "group_quest", "save_the_land_quest", "island_quests", "training_and_quest"],
    premise: /\b(?:on (?:a|an|their) (?:\w+ ){0,2}quest|save (?:a|the|their|her|his) (?:realm|kingdom|world|land)|embark(?:s|ing)? on (?:a|an) (?:dangerous|epic|perilous) journey)\b/i,
  },
  {
    key: "courtship",
    traits: ["courtship_drama", "seasonal_matchmaking", "intimate_future_romance", "devoted_lovers", "flawed_lovers", "first_love", "fake_relationship", "lasting_love_story", "on_off_relationship_arc", "love_after_erasure"],
    premise: /\b(?:fall(?:s|ing)? in love|fake dating|pretend to date|second chance at love|courtship|marriage of convenience|love triangle|star[ -]crossed lovers)\b/i,
  },
  {
    key: "survival",
    traits: ["survival_story", "survival_arc", "battle_hardened_survivors", "escape_and_pursuit", "escape_from_hidden_threat"],
    premise: /\b(?:fight(?:s|ing)? (?:for survival|to survive)|must survive|struggl(?:es?|ing) to survive|race to survive|only survivor)\b/i,
  },
  {
    key: "antihero",
    traits: ["antihero_lead", "morally_compromised_protagonist", "morally_mixed_outlaw", "ambitious_mastermind"],
    premise: /\b(?:anti[ -]?hero|morally (?:gray|grey|ambiguous)|criminal mastermind|outlaw turned)\b/i,
  },
];

export function storyPreferences(signals: SwipeSignalV2[]): WeightedSignalV2[] {
  const result: WeightedSignalV2[] = [];
  for (const { key, traits } of interests) {
    const likes = new Set<string>();
    const dislikes = new Set<string>();
    for (const signal of signals) {
      if (signal.action === "skip" || !signal.narrativeTraits?.some(t => traits.includes(t))) continue;
      const id = String(signal.id || signal.title || "").trim().toLowerCase();
      if (id) (signal.action === "like" ? likes : dislikes).add(id);
    }
    // A single vote is ambiguous. Require two independent votes and a
    // clear margin. A shared trait should never become an automatic veto.
    const margin = likes.size - dislikes.size;
    if (Math.abs(margin) < 2) continue;
    result.push({
      value: key,
      weight: Math.sign(margin) * Math.min(1, Math.abs(margin) / 4),
      evidence: [...likes].map(id => "like:" + id).concat([...dislikes].map(id => "dislike:" + id)).sort(),
    });
  }
  return result.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight) || a.value.localeCompare(b.value)).slice(0, 3);
}

export function storyMatch(preferences: WeightedSignalV2[] = [], description = "") {
  if (!preferences.length || !description) return;
  const text = description.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")
    .split(/\b(?:(?:keywords|also by|other books in the series|series order|reviews?)\s*:|what readers are saying|praise for\b)/i)[0]
    .replace(/["“][^"”]{1,600}["”]\s*[—–-]\s*[A-Z]/g, " ");
  const matches = preferences.filter(p => interests.some(i => i.key === p.value && i.premise.test(text)));
  if (!matches.length) return;
  // Bound the whole adjustment even if the same scene supports several interests.
  const weights = matches.map(p => p.weight);
  return { adjustment: Math.max(0, ...weights) + Math.min(0, ...weights), interests: matches.map(p => p.value) };
}

// Apply only when ordering eligible candidates. Keep retrieval and admission scores intact.
export function rankingScore(candidate: ScoredCandidate): number {
  const match = candidate.diagnostics?.storyMatch as ReturnType<typeof storyMatch>;
  return seriesRankingScore(candidate) + (match?.adjustment ?? 0);
}
