import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => {
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: {
      esModuleInterop: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });
  module._compile(outputText, filename);
};

const { selectRecommendations } = require("../app/recommender-v2/select.ts");
const { buildTasteProfile } = require("../app/recommender-v2/tasteProfile.ts");

const fantasyReader = buildTasteProfile({
  ageBand: "preteens",
  signals: [
    { action: "like", title: "How to Train Your Dragon", genres: ["fantasy adventure"], format: "movie", weight: 1 },
    { action: "like", title: "Star Wars Rebels", genres: ["science fiction space adventure"], format: "tv", weight: 1 },
  ],
});
const comedyReader = buildTasteProfile({
  ageBand: "preteens",
  signals: [{ action: "like", title: "Dog Man", genres: ["humor"], format: "graphicNovel", weight: 1 }],
});

function candidate(title, score, description, options = {}) {
  return {
    id: title,
    source: "googleBooks",
    title,
    description,
    creators: ["Author of " + title],
    formats: ["book"],
    genres: ["Fiction"],
    themes: [],
    tones: [],
    characterDynamics: [],
    matchedSignals: ["adventure"],
    score,
    scoreBreakdown: { genreFacetMatch: 6, sourceQualityRelevance: 3, ageBandSuitability: 1 },
    rejectedReasons: [],
    diagnostics: {},
    raw: {},
    ...options,
  };
}

const adultLead = candidate("When You Had Power (Nothing is Promised 1)", 28,
  "In 2050, families make a legal vow of care. Power engineer Lucía Ramirez long ago lost her family to a climate-driven plague.");
const comedy = candidate("Detention for Two", 26,
  "Two classmates scheme to escape detention in this middle grade comedy.");
const queryOnly = candidate("Trouble on the Ring Road", 25, "Travelers are stranded on an island.",
  { diagnostics: { queryText: "middle grade fantasy dragons" } });
const jobInYouthBook = candidate("Mechanical Wings", 24,
  "Power engineer Mae Chen helps her younger sister fit dragon wings in this middle grade fantasy.",
  { formats: ["graphicNovel"] });
const chapterBook = candidate("Dragon Storm #5: Kai and Boneshadow", 14,
  "Young Kai and his fellow dragonseers must use their powers to protect their kingdom in this action-packed chapter-book fantasy.");
const pictureBook = candidate("The Baby Dragon", 35, "A picture book about a baby dragon's first quest.",
  { genres: ["Juvenile Fiction", "Picture Books", "Fantasy"] });
const adultAudience = candidate("The Last Contract", 17,
  "An isolated village bargains with a mysterious traveler.",
  { raw: { volumeInfo: { categories: ["Adult Fiction / Fantasy"] } } });
const unrelatedRole = candidate("The Missing Plans", 27,
  "Sam finds a clue and asks power engineer Lucía Ramirez for advice.");

function ranked(reader, limit, books) {
  return selectRecommendations(structuredClone(books), reader, limit).selected.map((book) => book.title);
}

const mixed = [adultLead, comedy, queryOnly, jobInYouthBook, chapterBook, pictureBook];
assert.deepEqual(ranked(fantasyReader, 6, mixed),
  [jobInYouthBook, comedy, queryOnly, chapterBook, adultLead, pictureBook].map((book) => book.title));
assert.deepEqual(ranked(fantasyReader, 2, mixed), [jobInYouthBook.title, comedy.title],
  "Strong fantasy reaches the cutoff without moving unrelated comedy.");
assert.deepEqual(ranked(comedyReader, 6, mixed),
  [adultLead, comedy, queryOnly, jobInYouthBook, chapterBook, pictureBook].map((book) => book.title));
assert.deepEqual(ranked(fantasyReader, 3, [adultLead, comedy, queryOnly]),
  [adultLead.title, comedy.title, queryOnly.title], "Query text alone never triggers promotion.");
assert.deepEqual(ranked(fantasyReader, 3, [unrelatedRole, adultAudience, chapterBook]),
  [unrelatedRole.title, chapterBook.title, adultAudience.title], "A supporting adult character leaves the original slot alone.");
const dislikedFantasy = { ...chapterBook, scoreBreakdown: { ...chapterBook.scoreBreakdown, avoidSignalPenalty: -3 } };
assert.deepEqual(ranked(fantasyReader, 2, [adultLead, dislikedFantasy]), [adultLead.title, chapterBook.title],
  "A clear Dislike prevents fantasy promotion.");
console.log("PASS: Pre-Teen fantasy age fit, scope, fallback, graphic novels, and dislike handling.");
