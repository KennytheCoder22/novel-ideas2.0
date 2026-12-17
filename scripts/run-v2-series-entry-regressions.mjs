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
const { seriesEntryReason, seriesRankingScore } = require("../app/recommender-v2/seriesEntry.ts");
const reader = profile("preteens", votes);
const reason = (fields, p = reader) => seriesEntryReason({ ...garden, ...fields }, p);
const numbered = n => ({ raw: { volumeInfo: { seriesInfo: { bookDisplayNumber: n } } } });

test("later entries use publisher numbering and continuation evidence", () => {
  for (const fields of [{ title: "Harbor, Book Seven" }, { subtitle: "Volume 2" }, { title: "Harbor #3" }, numbered("4")]) {
    assert.equal(reason(fields), "numbered_continuation");
  }
  assert.equal(reason({ description: "Book 3 in the Harbor series." }), "publisher_volume");
  assert.equal(reason({ description: "In this sequel to Harbor, a pilot returns." }), "explicit_continuation");
  assert.equal(reason({ description: "The saga begun in Harbor continues." }), "explicit_continuation");
});

test("distinguishes incomplete sets from entry collections and counts", () => {
  assert.equal(reason({ description: "Books Two and Three of the series." }), "bundle_starts_late");
  assert.equal(reason({ subtitle: "Volumes 3–5" }), "bundle_starts_late");
  for (const title of ["Books 1-3", "Books One and Two", "A Two-Book Collection"]) {
    assert.equal(reason({ title }), undefined);
  }
});

test("explicit independent reading and openers override numbering", () => {
  for (const description of ["Can be read as a series or in any order.", "A standalone novel.",
    "A prequel to Harbor.", "The first book in the series. Books 2 and 3 also available."]) {
    assert.equal(reason({ title: "Harbor #3", description }), undefined);
  }
  assert.equal(reason({ ...numbered("1"), description: "Books 2 and 3 also available." }), undefined);
});

test("retrieval, promotions and mentions of other works are insufficient", () => {
  assert.equal(reason({ diagnostics: { queryText: "Book 3 in a series" } }), undefined);
  assert.equal(reason({ subtitle: "#2 New York Times bestseller" }), undefined);
  assert.equal(reason({ description: "Also by: Book 4 in the Harbor saga." }), undefined);
  assert.equal(reason({ description: "A series of mysteries. Two friends return." }), undefined);
});

test("preserves local, Kids and other provider policies", () => {
  for (const source of ["localLibrary", "openLibrary"]) {
    assert.equal(reason({ source, title: "Harbor #3" }), undefined);
  }
  assert.equal(reason({ title: "Harbor #3" }, profile("kids", votes)), undefined);
});

test("ranking cost applies once, preserves eligibility scores and allows stronger matches", () => {
  for (const band of ["preteens", "teens", "adult"]) {
    const [start, later] = scoreCandidates([
      { ...garden, ...numbered("4"), id: "late" }, garden,
    ], profile(band, votes));
    assert.equal(start.id, garden.id);
    assert.equal(later.score, start.score);
    assert.equal(seriesRankingScore(later), later.score - 3);
    assert.ok(seriesRankingScore({ ...later, score: start.score + 4 }) > seriesRankingScore(start));
  }
});

test("final selection favors a close alternative and keeps the later book available", () => {
  const make = (title, score) => {
    const description = "A middle-grade mystery about two friends investigating a theft at school.";
    const categories = ["Juvenile Fiction", "Mystery"];
    const [book] = scoreCandidates([{ ...garden, title, id: title, description,
      creators: [title + " Author"], genres: categories, maturityBand: "preteens",
      raw: { volumeInfo: { description, categories, pageCount: 160 } },
      diagnostics: { googleBooksAudienceBand: "preteens", googleBooksPublicationShape: "novel" },
    }], reader);
    return { ...book, score };
  };
  const late = make("River Town, Book Three", 21);
  const first = make("The Library Secret", 20);
  const order = books => selectRecommendations(books, reader, 10).selected.map(b => b.id);
  assert.deepEqual(order([late, first]), [first.id, late.id]);
  assert.deepEqual(order([late]), [late.id]);
  assert.deepEqual(order([first, { ...late, score: 25 }]), [late.id, first.id]);
});
