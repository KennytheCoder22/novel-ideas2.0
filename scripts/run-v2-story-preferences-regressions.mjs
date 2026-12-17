import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => {
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  module._compile(outputText, filename);
};

const { buildTasteProfile } = require("../app/recommender-v2/tasteProfile.ts");
const { scoreCandidates } = require("../app/recommender-v2/score.ts");


const { storyPreferences, storyMatch, rankingScore } = require("../app/recommender-v2/storyPreferences.ts");
const { cardIdentityKey, cardCategoryFromTags } = require("../data/swipeDecks/cardMetadata.ts");
const vote = (id, action = "like", ...narrativeTraits) => ({ id, action, narrativeTraits });
const mystery = id => vote(id, "like", "investigation", "case_solving", "investigation");

test("real swipe converter preserves character and story traits across media", () => {
  const screen = readFileSync(new URL("../screens/SwipeDeckScreen.tsx", import.meta.url), "utf8");
  const start = screen.indexOf("function formatFromTagsForV2");
  const end = screen.indexOf("type TwentyQAxis", start);
  const js = ts.transpileModule(screen.slice(start, end), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
  const convert = new Function("cardIdentityKey", "cardCategoryFromTags", js + "\nreturn swipeHistoryToV2Signals;")(cardIdentityKey, cardCategoryFromTags);
  const signals = convert([
    { direction: "like", card: { title: "Pilot", tags: ["media:tv"], semantic: { characterTraits: ["loyal_crew"] } } },
    { direction: "like", card: { title: "Journey", tags: ["media:game"], semantic: { storyTraits: ["team_building"] } } },
  ]);
  const reader = buildTasteProfile({ ageBand: "teens", signals });
  assert.deepEqual(reader.storyPreferences.map(p => p.value), ["teamwork"]);
  assert.deepEqual(reader.characterDynamics, []);
  assert.equal(reader.themes.some(t => /loyal_crew|team_building/.test(t.value)), false);
});

test("one card, repeated aliases and skips cannot create a preference", () => {
  assert.deepEqual(storyPreferences([mystery("a"), mystery("a"), { ...mystery("b"), action: "skip" }]), []);
  const votes = [mystery("b"), mystery("a")];
  assert.deepEqual(storyPreferences(votes), storyPreferences([...votes].reverse()));
  assert.equal(storyPreferences(votes)[0].weight, 0.5);
});

test("counterevidence dampens repeated dislikes and close splits stay neutral", () => {
  const dislikes = ["a", "b", "c"].map(id => vote(id, "dislike", "courtship_drama"));
  const shared = vote("d", "like", "first_love");
  assert.equal(storyPreferences(dislikes)[0].weight, -0.75);
  const mixed = storyPreferences([...dislikes, shared]);
  assert.equal(storyMatch(mixed, "They fall in love.").adjustment, -0.5);
  assert.deepEqual(storyPreferences([...dislikes.slice(1), shared]), []);
  assert.equal(storyMatch(mixed, "Two friends form an unlikely alliance."), undefined);
});

test("ignore reviews, lists and incidental clues", () => {
  const prefs = storyPreferences([mystery("a"), mystery("b")]);
  for (const text of ["She passes along clues in drawings.", "Keywords: investigation",
    "What readers are saying: solve the crime", '"A thrilling investigation" —Jane Doe']) {
    assert.equal(storyMatch(prefs, text), undefined);
  }
});

test("bound the number and combined weight of interests", () => {
  const votes = ["a", "b", "c", "d"].map(id => vote(id, "like", "case_solving", "team_up", "quest_structure", "survival_arc"));
  const prefs = storyPreferences(votes);
  assert.equal(prefs.length, 3);
  const match = storyMatch(prefs, "They team up on a quest to solve the crime and fight for survival.");
  assert.equal(match.interests.length, 3);
  assert.equal(match.adjustment, 1);
});

test("only premise evidence reorders close matches while raw eligibility scores stay intact", () => {
  const profile = buildTasteProfile({ ageBand: "teens", signals: [mystery("a"), mystery("b")] });
  for (const source of ["googleBooks", "localLibrary"]) {
    const candidate = { title: "Investigation", source, creators: [], formats: [], genres: [], themes: [],
      tones: [], characterDynamics: [], diagnostics: { queryText: "investigation" }, raw: {} };
    const [hit, other] = scoreCandidates([
      { ...candidate, id: "other", description: "Two sisters visit a village." },
      { ...candidate, id: "hit", description: "Two sisters investigate a theft." },
    ], profile);
    assert.equal(hit.id, "hit");
    assert.equal(other.diagnostics.storyMatch, undefined);
    assert.equal(hit.score, other.score);
    assert.equal(rankingScore(hit) - rankingScore(other), 0.5);
  }
});
