import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => {
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  module._compile(outputText, filename);
};

const { normalizeSourceResults } = require("../app/recommender-v2/normalize.ts");
const { scoreCandidates } = require("../app/recommender-v2/score.ts");
const { selectRecommendations } = require("../app/recommender-v2/select.ts");
const { buildTasteProfile } = require("../app/recommender-v2/tasteProfile.ts");

const goosebumps = { title: "Goosebumps", action: "dislike", tags: ["horror", "spooky", "mystery", "playful", "series"] };
const adventure = { title: "Space Team", action: "like", genres: ["science fiction"], tags: ["adventure", "robots", "monsters"] };

const intense = {
  id: "mine", title: "The Creatures of Killburn Mine",
  description: "A meteorite harbouring an alien lifeform crashes to Earth with horrifying consequences in this gruesome and gripping tale from master of creepy sci-fi Dan Smith.",
  authors: ["Dan Smith"], formats: ["book"],
};
const adventureBook = {
  id: "cardboard", title: "The Cardboard Kingdom",
  description: "A neighborhood of kids use cardboard costumes to become robots and monsters on a quest before school starts.",
  authors: ["Chad Sell"], formats: ["graphicNovel"],
};

function score(records, signals, ageBand = "preteens", source = "googleBooks") {
  const profile = buildTasteProfile({ ageBand, signals });
  const candidates = normalizeSourceResults([{ source, status: "succeeded", rawItems: records, diagnostics: {} }]);
  return { profile, ranked: scoreCandidates(candidates, profile) };
}

test("a Goosebumps Dislike pushes gruesome sci-fi below a cleaner adventure", () => {
  const { ranked, profile } = score([intense, adventureBook], [adventure, goosebumps]);
  const horror = ranked.find(book => book.id === "mine");
  assert.ok(horror.diagnostics.metadataBackedMatchedDislikedSignals.includes("horror"));
  assert.ok(horror.scoreBreakdown.avoidSignalPenalty <= -8);
  assert.equal(ranked[0].id, "cardboard");
  assert.equal(ranked[0].scoreBreakdown.avoidSignalPenalty, undefined);
  assert.equal(selectRecommendations(ranked, profile, 1).selected[0].id, "cardboard");
});

test("disliked horror can match a real synopsis across providers, including without horror categories", () => {
  for (const source of ["googleBooks", "openLibrary"]) {
    for (const phrase of ["a gruesome story", "a gory scene", "a story of body horror", "graphic violence"]) {
      const row = { ...intense, description: phrase };
      const { ranked: [result] } = score([row], [adventure, goosebumps], "preteens", source);
      assert.ok(result.diagnostics.metadataBackedMatchedDislikedSignals.includes("horror"), phrase);
    }
  }
});

test("a skip, mixed horror preference, or unrelated Dislike does not add the severe-horror penalty", () => {
  const unrelated = { title: "Dragon Flight", action: "dislike", genres: ["fantasy"], tags: ["dragon"] };
  for (const signals of [
    [adventure, { ...goosebumps, action: "skip" }],
    [adventure, goosebumps, { title: "Scary Stories", action: "like", genres: ["horror"] }],
    [adventure, unrelated],
  ]) {
    const { ranked: [result] } = score([intense], signals);
    assert.ok(!result.diagnostics.metadataBackedMatchedDislikedSignals.includes("horror"));
  }
});

test("retrieval wording, titles alone, and mild monster stories do not create an intense match", () => {
  const rows = [
    { ...adventureBook, queryText: "gruesome horror", facets: ["horror"] },
    { ...adventureBook, id: "title-only", title: "The Gruesome Horror Costume", description: "Friends build costumes for a school parade." },
    { ...adventureBook, id: "mild", description: "Kids investigate a spooky noise and befriend a monster." },
  ];
  const { ranked } = score(rows, [adventure, goosebumps]);
  assert.ok(ranked.every(book => !book.diagnostics.metadataBackedMatchedDislikedSignals.includes("horror")));
  assert.ok(ranked.every(book => Number(book.scoreBreakdown.avoidSignalPenalty || 0) > -8));
});

test("specific disliked subject terms get more weight only for Pre-Teens", () => {
  const dislike = { title: "Dragon Flight", action: "dislike", genres: ["dragon", "fantasy"] };
  const row = { ...adventureBook, description: "A dragon tempts a child away from school." };
  const { ranked: [preteen], profile } = score([row], [adventure, dislike]);
  const { ranked: [teen] } = score([row], [adventure, dislike], "teens");
  assert.ok(preteen.scoreBreakdown.avoidSignalPenalty < teen.scoreBreakdown.avoidSignalPenalty);
  assert.ok(!profile.avoidSignals.some(signal => signal.value === "fantasy"));
  assert.deepEqual(preteen.diagnostics.metadataBackedMatchedDislikedSignals, ["dragon"]);
});
