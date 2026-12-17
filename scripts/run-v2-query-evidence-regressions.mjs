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
const { selectRecommendations } = require("../app/recommender-v2/select.ts");

const profile = (ageBand, signals) => buildTasteProfile({ ageBand, signals });
const votes = [
  { action: "like", title: "The Lost Letter", genres: ["mystery"], tones: ["playful"], themes: ["space"] },
  { action: "dislike", title: "The Dark Tower", genres: ["horror"] },
];
const garden = {
  id: "garden", title: "Green Window", description: "Two neighbors plant a garden.",
  creators: ["A. Gardener"], formats: ["book"], genres: [], themes: [], tones: [],
  characterDynamics: [], diagnostics: {}, raw: {}, source: "googleBooks",
};
const query = {
  queryText: "mystery horror garden workbook young adult",
  queryFamily: "playful", facets: ["space", "horror"],
  originalPlannedQuery: "mystery novel",
};
const withQuery = (book, fields) => ({
  ...book, diagnostics: { ...book.diagnostics, ...fields }, raw: { ...book.raw, ...fields },
});

for (const band of ["kids", "preteens", "teens", "adult"]) {
  test(band + " retrieval fields cannot create positive, negative, quality or audience evidence", () => {
    const reader = profile(band, votes);
    for (const source of ["googleBooks", "openLibrary", "localLibrary", "comicVine", "kitsu", "nyt"]) {
      const doc = { ...garden, source };
      const [control] = scoreCandidates([doc], reader);
      for (const fields of [query, { queryText: "mystery novel" }, { queryFamily: "mystery" }, { facets: ["mystery"] }]) {
        const [trial] = scoreCandidates([withQuery(doc, fields)], reader);
        assert.deepEqual(trial.scoreBreakdown, control.scoreBreakdown, source);
        assert.deepEqual(trial.matchedSignals, control.matchedSignals);
        assert.deepEqual(trial.diagnostics.metadataBackedMatchedLikedSignals, []);
        assert.deepEqual(trial.diagnostics.metadataBackedMatchedDislikedSignals, []);
        assert(trial.diagnostics.queryTextSignalsRemovedFromTasteMatch.includes("mystery"));
        assert.equal(trial.diagnostics.queryText, fields.queryText);
      }
    }
  });
}

test("document evidence still counts, with no extra credit for repeating it in retrieval", () => {
  const reader = profile("teens", votes);
  for (const evidence of [{ description: "A mystery with gruesome horror." },
    { genres: ["Mystery", "Horror"] }, { raw: { subject: ["Mystery", "Horror"] } }]) {
    const doc = { ...garden, ...evidence };
    const [first] = scoreCandidates([doc], reader);
    const [again] = scoreCandidates([withQuery(doc, query)], reader);
    assert.equal(first.score, again.score);
    assert(again.diagnostics.metadataBackedMatchedLikedSignals.includes("mystery"));
    assert(again.diagnostics.metadataBackedMatchedDislikedSignals.includes("horror"));
    assert(!again.diagnostics.queryTextSignalsRemovedFromTasteMatch.includes("mystery"));
  }
});

test("catalog audience corroboration requires both category and publisher description", () => {
  const age = volumeInfo => scoreCandidates([{ ...garden, diagnostics: { queryText: "middle grade fantasy" },
    raw: { volumeInfo } }], profile("preteens", votes))[0].scoreBreakdown.ageBandSuitability;
  const categories = ["Juvenile Fiction"];
  const description = "A middle-grade graphic novel about secrets.";
  assert.equal(age({ categories }), age({}));
  assert.equal(age({ description }), age({}));
  assert(age({ categories, description }) > age({}));
});

function edition(title, description, pageCount, score) {
  const categories = ["Juvenile Fiction", "Journey"];
  return { ...garden, creators: [title + " Author"], id: title, title, description, genres: categories, maturityBand: "kids",
    raw: { contentMaturity: "not_mature", volumeInfo: { description, categories, pageCount } },
    diagnostics: { googleBooksAudienceBand: "kids", googleBooksPublicationShape: "novel" },
    score, scoreBreakdown: { genreFacetMatch: score, sourceQualityRelevance: 3 },
    matchedSignals: ["positiveTasteMatch:journey"], rejectedReasons: [] };
}
test("compact animal stories require two preferences and independent book evidence", () => {
  const rank = (themes, description, pageCount = 40) => {
    const reader = profile("kids", [{ title: "A Day Out", action: "like", themes, genres: ["adventure", "journey"] }]);
    const long = edition("The Magic Valley", "A dragon finds friendship on an adventure.", 300, 50);
    const short = edition("The Traveling Bear", description, pageCount, 10);
    const books = [long, short].map(b => withQuery(b, { queryText: "picture book bear adventure" }));
    const result = selectRecommendations(books, reader, 10).selected;
    assert.equal(result.length, 2);
    return result[0].title;
  };
  const story = "A bear sets off on an adventure with friends.";
  const both = ["picture book", "animals"];
  assert.equal(rank(both, story), "The Traveling Bear");
  assert.equal(rank(["picture book"], story), "The Magic Valley");
  assert.equal(rank(["animals"], story), "The Magic Valley");
  assert.equal(rank(both, "A child sets off on an adventure."), "The Magic Valley");
  assert.equal(rank(both, story, 250), "The Magic Valley");
});
