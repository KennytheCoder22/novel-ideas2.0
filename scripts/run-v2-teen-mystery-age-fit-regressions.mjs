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

const mysteryReader = buildTasteProfile({
  ageBand: "teens",
  signals: [
    { action: "like", title: "A Good Girl's Guide to Murder", genres: ["mystery / crime"], format: "book", weight: 1 },
    { action: "like", title: "One of Us Is Lying", genres: ["mystery / thriller"], format: "book", weight: 1 },
  ],
});
const adventureReader = buildTasteProfile({
  ageBand: "teens",
  signals: [{ action: "like", title: "Fortnite", genres: ["science fiction adventure"], format: "book", weight: 1 }],
});

function candidate(title, score, description, options = {}) {
  return {
    id: title,
    source: "googleBooks",
    title,
    description,
    creators: ["Author of " + title],
    formats: ["book"],
    genres: ["Fiction", "Mystery & Detective"],
    themes: ["mystery"],
    tones: [],
    characterDynamics: [],
    matchedSignals: ["mystery"],
    score,
    scoreBreakdown: { genreFacetMatch: 6, sourceQualityRelevance: 3, ageBandSuitability: 1 },
    rejectedReasons: [],
    diagnostics: {},
    raw: {},
    ...options,
  };
}

const privateEye = candidate("The Harbor Files", 28,
  "Private investigator Ruth Reyes is hired to find a missing teenager and uncovers a conspiracy in the harbor.");
const officer = candidate("The Fairground Case", 24,
  "When a teenager is found dead, Detective Mark Turner is assigned to uncover the killer.");
const neutral = candidate("Who Cut the Power?", 25,
  "After a blackout, a group of stranded guests search the hotel for signs of who committed a murder.", {
    diagnostics: { queryText: "young adult mystery teen detective private investigator" },
  });
const studentSleuth = candidate("The Locked Gym", 13,
  "High school junior Amina Reyes investigates two disappearances after finding a clue behind the gym.");
const catalogMystery = candidate("The Bell Tower Puzzle", 11,
  "Students work out who is sending anonymous threats and solve the murder of a classmate.", {
    raw: { volumeInfo: { categories: ["Young Adult Fiction / Mysteries & Detective Stories"] } },
  });
const teenPrivateEye = candidate("The Hallway Case", 9,
  "A teenage detective opens a private investigator office in a garage and solves a mystery at school.");
const queryOnly = candidate("Trouble on the Ring Road", 23,
  "A group of travelers tries to solve a crime after their bus breaks down.", {
    diagnostics: { queryText: "young adult mystery starring a teen sleuth" },
  });

function ranked(reader, limit, books) {
  return selectRecommendations(structuredClone(books), reader, limit).selected.map(book => book.title);
}

const mixed = [privateEye, neutral, officer, queryOnly, studentSleuth, catalogMystery, teenPrivateEye];
assert.deepEqual(ranked(mysteryReader, 7, mixed), [
  studentSleuth.title, neutral.title, catalogMystery.title, queryOnly.title, teenPrivateEye.title, privateEye.title, officer.title,
]);
assert.deepEqual(ranked(mysteryReader, 2, mixed), [studentSleuth.title, neutral.title],
  "A high-scoring private investigator cannot consume a slot ahead of a teen investigator.");
assert.deepEqual(ranked(mysteryReader, 4, [privateEye, neutral, officer, queryOnly]),
  [privateEye.title, neutral.title, officer.title, queryOnly.title], "Safe fallback order is retained without a teen-led option.");
assert.deepEqual(ranked(adventureReader, 7, mixed),
  [privateEye.title, neutral.title, officer.title, queryOnly.title, studentSleuth.title, catalogMystery.title, teenPrivateEye.title]);
assert.deepEqual(ranked(mysteryReader, 2, [{
  ...studentSleuth,
  maturityBand: "adult",
  description: "A teenage detective investigates a murder in this explicitly adult novel with graphic sexual content.",
}, privateEye]), [privateEye.title], "The age-fit preference cannot override content safety.");


const teenWithCop = candidate("The Unmarked Letter", 26,
  "A detective helps two students decipher the threats in this young adult mystery.", {
    genres: ["Young Adult Fiction", "Mystery & Detective"],
    raw: { subject: ["Police detectives", "Young Adult Fiction"] },
  });
assert.deepEqual(ranked(mysteryReader, 3, [privateEye, teenWithCop, catalogMystery]),
  [catalogMystery.title, teenWithCop.title, privateEye.title],
  "Mixed evidence does not move a book out of its original slot.");

console.log("PASS: Teen mysteries rank ahead of adult detectives without changing safe fallback, unrelated books, or safety gates.");

const mysteryReaderWithDislikes = buildTasteProfile({
  ageBand: "teens",
  signals: [
    { action: "like", genres: ["mystery crime"] },
    { action: "like", genres: ["mystery suspense"] },
    { action: "dislike", genres: ["fantasy epic"] },
    { action: "dislike", genres: ["romance coming of age"] },
  ],
});
const reporter = candidate("The County Line", 36,
  "When local newspaper reporter Cal Morris begins to uncover a series of strange deaths, the town closes ranks. Two of the murder victims attend the local high school.");
const royalRomance = candidate("The Glass Crown", 40,
  "A historical fantasy about forbidden love and royal romance. A princess falls for a prince from a rival kingdom.", {
    genres: ["Young Adult Fiction / Fantasy", "Young Adult Fiction / Romance"],
  });
const romanticMystery = candidate("The Winter Hall", 27,
  "High school junior Nadia Chen investigates a suspicious death in the dorms. The teen mystery has a hint of romance.");
const teenSpy = candidate("The Secret Assignment", 30,
  "Sixteen-year-old Emma is a spy and investigates a criminal network in this young adult spy thriller.", {
    genres: ["Young Adult Fiction / Spy Thrillers"],
  });
const mixedMysteryAndFantasy = [royalRomance, reporter, teenSpy, romanticMystery, studentSleuth];
assert.deepEqual(ranked(mysteryReaderWithDislikes, 5, mixedMysteryAndFantasy), [
  romanticMystery.title, studentSleuth.title, teenSpy.title, royalRomance.title, reporter.title,
], "Prioritize teen investigations over an adult-led thriller and strongly disliked fantasy romance, without moving a teen spy thriller across unrelated slots.");
assert.deepEqual(ranked(mysteryReaderWithDislikes, 2, mixedMysteryAndFantasy),
  [romanticMystery.title, studentSleuth.title], "The lead preference applies before cutting the slate to the requested size.");
assert.deepEqual(ranked(mysteryReader, 5, mixedMysteryAndFantasy), [
  royalRomance.title, romanticMystery.title, teenSpy.title, studentSleuth.title, reporter.title,
], "The fantasy-romance demotion requires swipe evidence, while an adult professional lead still weighs against an explicit teen investigator.");
assert.deepEqual(ranked(adventureReader, 5, mixedMysteryAndFantasy),
  mixedMysteryAndFantasy.map((book) => book.title), "The rerank is scoped to mystery readers.");
const readerWithFantasyLikes = buildTasteProfile({
  ageBand: "teens",
  signals: [
    { action: "like", genres: ["mystery crime", "romantic fantasy"] },
    { action: "dislike", genres: ["fantasy epic", "romance coming of age"] },
  ],
});
assert.equal(ranked(readerWithFantasyLikes, 5, mixedMysteryAndFantasy)[0], royalRomance.title,
  "Mixed likes keep fantasy romance eligible for its original rank.");

const readerWhoSkippedFantasy = buildTasteProfile({
  ageBand: "teens",
  signals: [
    { action: "like", genres: ["mystery suspense"] },
    { action: "skip", genres: ["fantasy epic", "romance"] },
  ],
});
assert.equal(ranked(readerWhoSkippedFantasy, 5, mixedMysteryAndFantasy)[0], royalRomance.title,
  "Skipping a genre does not count as a dislike.");
assert.deepEqual(ranked(mysteryReaderWithDislikes, 2, [royalRomance, reporter]),
  [royalRomance.title, reporter.title], "Fallbacks retain their order when no teen-led mystery is available.");

console.log("PASS: Teen-led mysteries outrank adult-led thrillers and strongly disliked fantasy romance.");
