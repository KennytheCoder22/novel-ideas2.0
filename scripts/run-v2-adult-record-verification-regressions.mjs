
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => {
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  });
  module._compile(outputText, filename);
};

const { normalizeSourceResults } = require("../app/recommender-v2/normalize.ts");
const { scoreCandidates } = require("../app/recommender-v2/score.ts");
const { selectRecommendations } = require("../app/recommender-v2/select.ts");
const { buildTasteProfile } = require("../app/recommender-v2/tasteProfile.ts");

const profile = buildTasteProfile({
  ageBand: "adult",
  signals: [
    { action: "like", title: "Space Survival", genres: ["science fiction"], themes: ["outer space", "survival"] },
    { action: "like", title: "Alien Contact", genres: ["science fiction"], themes: ["space travel", "alien contact"] },
    { action: "like", title: "The Hiding Place", genres: ["thriller", "crime"], themes: ["suspense"] },
  ],
});

function record(id, title, author, subjects, extra = {}) {
  return {
    id, sourceId: id, key: id, title, author_name: [author], first_publish_year: 2021, formats: ["book"],
    subject: subjects, subject_facet: subjects, subject_key: subjects.map(subject => subject.toLowerCase().replace(/[, ]+/g, "_")),
    genres: subjects, themes: subjects, queryText: "science fiction thriller", queryFamily: "speculative", ...extra,
  };
}

const sentinel = record("/works/OL26597915W", "Sentinel", "T. M. Haviland",
  ["Fiction, science fiction, general", "Fiction, thrillers, general"]);
const sweetpea = record("/works/OL44608094W", "Sweetpea", "J. S. Hodge",
  ["Fiction, science fiction, general", "Fiction, thrillers, suspense"], { first_publish_year: 2025 });
const orbs = record("/works/OL21548564W", "Orbs", "Nicholas Sansbury Smith",
  ["Fiction, science fiction, action & adventure", "Fiction, thrillers, general", "Human-alien encounters", "Outer space"], { cover_i: 13184808 });
const described = record("/works/OL10001W", "A Signal in the Deep", "A. Example",
  sentinel.subject, { description: "When an alien craft strikes the station, a scientist battles to keep the stranded crew alive in outer space." });

function select(rows, limit = 10) {
  const candidates = normalizeSourceResults([{ source: "openLibrary", rawItems: rows, status: "succeeded", diagnostics: {} }]);
  const scored = scoreCandidates(candidates, profile);
  return selectRecommendations(scored, profile, limit);
}

const result = select([sentinel, sweetpea, orbs, described]);
assert.deepEqual(result.selected.map(book => book.title).sort(), [described.title, orbs.title].sort(),
  "Keep documented works and reject catalog rows with only broad subject labels.");
assert.equal(result.rejectedReasons.adult_openlibrary_missing_work_details, 2);
assert.deepEqual(select([sentinel, sweetpea], 1).selected, [],
  "The empty-slate and low-score recovery paths cannot bring back sparse records.");

const placeholder = { ...sentinel, description: "No description is available for this title.", cover_i: 123 };
assert.deepEqual(select([placeholder]).selected, [], "A placeholder or cover alone does not substantiate a book match.");
assert.deepEqual(select([{ ...described, title: sentinel.title, creators: [sentinel.author_name[0]] }]).selected.map(book => book.title),
  [sentinel.title], "A documented edition of the same title stays eligible.");
console.log("PASS: Adult Open Library eligibility requires story evidence and preserves described and specifically cataloged books.");
