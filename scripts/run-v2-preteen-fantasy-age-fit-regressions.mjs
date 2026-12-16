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
const comedyLikes = [
  { action: "like", title: "Comic Detectives", genres: ["comedy"], format: "graphicNovel" },
  { action: "like", title: "The Clumsy Team", genres: ["comedy adventure"], format: "movie" },
];
const fantasyDislikes = [
  { action: "dislike", title: "Sorcerer School", genres: ["fantasy adventure friendship"] },
  { action: "dislike", title: "Magic Island", genres: ["fantasy adventure friendship"] },
];
const readerWith = (signals) => buildTasteProfile({ ageBand: "preteens", signals });
const documented = (text, options = {}) => ({
  ...options, raw: { volumeInfo: { description: text } },
});
const sequelSynopsis = "Two friends return to their town in this new fantasy adventure. Witches and werewolves plan a takeover.";
const sequel = candidate("A Wand for the Wolves", 30, sequelSynopsis, documented(sequelSynopsis));
const harmless = candidate("The Clubhouse Caper", 25, "The friends investigate a neighborhood theft.");
const comedySynopsis = "In this middle grade comedy, two friends put on a stand-up comedy show.";
const chapterComedy = candidate("Detention with Jokes", 17, comedySynopsis, documented(comedySynopsis));
const horrorComedy = candidate("Werewolf Jokes #2", 16, "A middle grade comedy about werewolves.",
  documented("A middle grade comedy about werewolves."));
const pictureComedy = candidate("Jokes at Naptime", 18, "A funny picture book.", {
  ...documented("A middle grade comedy with cartoon animals."), genres: ["Picture Books"],
});
const queryComedy = candidate("A Very Funny Recess", 19, comedySynopsis, {
  diagnostics: { queryText: "middle grade comedy" }, raw: { volumeInfo: {} },
});
const comedySlate = [sequel, harmless, queryComedy, chapterComedy, horrorComedy, pictureComedy];
const beforeComedy = comedySlate.map((book) => book.title);
const comedyAndDislikes = readerWith([...comedyLikes, ...fantasyDislikes]);
assert.deepEqual(ranked(comedyAndDislikes, 6, comedySlate),
  [chapterComedy.title, harmless.title, queryComedy.title, sequel.title, horrorComedy.title, pictureComedy.title]);
assert.deepEqual(ranked(comedyAndDislikes, 2, [sequel, harmless, chapterComedy]), [chapterComedy.title, harmless.title],
  "A documented age-fit comedy beats a supernatural sequel at the cutoff.");
assert.equal(ranked(comedyAndDislikes, 1, [sequel])[0], sequel.title, "Keep the sequel when there is no comedy alternative.");
for (const signals of [
  comedyLikes,
  [...comedyLikes, fantasyDislikes[0], { ...fantasyDislikes[1], action: "skip" }],
  [comedyLikes[0], ...fantasyDislikes],
  [...comedyLikes, ...fantasyDislikes, { action: "like", title: "Dragon Stories", genres: ["fantasy"] }],
]) {
  assert.deepEqual(ranked(readerWith(signals), 6, comedySlate), beforeComedy, "Require consistent positive and negative evidence.");
}
const openLibraryComedy = {
  ...chapterComedy,
  source: "openLibrary",
  formats: ["graphicNovel"],
  raw: { rawOpenLibraryDoc: { description: { value: comedySynopsis } } },
};
assert.deepEqual(ranked(comedyAndDislikes, 2, [sequel, openLibraryComedy]), [openLibraryComedy.title, sequel.title],
  "Verified Open Library comic metadata can outrank a Google Books supernatural sequel.");
const comedyOutsideAge = candidate("Adult Comedy Tour", 16, "A middle grade comedy featured in a retrospective.",
  { ...documented("A middle grade comedy featured in a retrospective."), genres: ["Adult Fiction"] });
assert.equal(ranked(comedyAndDislikes, 1, [sequel, comedyOutsideAge])[0], sequel.title);
console.log("PASS: Pre-Teen age fit and evidence-backed fantasy and comedy ranking.");
