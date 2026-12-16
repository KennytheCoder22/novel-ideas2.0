import assert from "node:assert/strict";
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
const { buildSearchPlan } = require("../app/recommender-v2/searchPlan.ts");
const { scoreCandidates } = require("../app/recommender-v2/score.ts");
const { selectRecommendations } = require("../app/recommender-v2/select.ts");
const { applyKidsGoogleBooksPreScoringGate } = require("../app/recommender-v2/engine.ts");
const { likedKidsFocusedTopics } = require("../app/recommender-v2/kidsFocusedTopics.ts");
const { buildOpenLibraryQueryPlansForRegression } = require("../app/recommender-v2/sources/openLibrarySource.ts");
const { openLibraryProfileForAgeBand } = require("../app/recommender-v2/sources/openLibraryProfiles.ts");
const { k2 } = require("../data/swipeDecks/k2.ts");

const ordinaryLike = { action: "like", title: "Puffin Rock", themes: ["animals", "friendship"], format: "book" };
const spaceLike = { action: "like", title: "WALL·E", themes: ["space", "robots"], format: "book" };
const buildingLike = { action: "like", title: "Goodnight, Goodnight, Construction Site", themes: ["building"], format: "book" };
const spaceSkip = { ...spaceLike, action: "skip" };
const spaceDislike = { ...spaceLike, title: "Ready Jet Go!", action: "dislike" };
const profile = (signals, ageBand = "kids") => buildTasteProfile({ ageBand, signals });
const googleQueries = taste => buildSearchPlan(taste, { googleBooks: true })
  .sourcePlans.find(plan => plan.source === "googleBooks").intents.map(intent => intent.query);
const base = profile([ordinaryLike]);
const mixed = profile([ordinaryLike, spaceLike, buildingLike]);
const spaceOnly = profile([ordinaryLike, spaceLike]);

assert.deepEqual(googleQueries(mixed), ["kids space picture book", "kids invention picture book", googleQueries(base)[0]]);
assert.deepEqual(googleQueries(spaceOnly), ["kids space picture book", ...googleQueries(base).slice(0, 2)]);
assert.deepEqual(googleQueries(profile([ordinaryLike, spaceSkip])), googleQueries(base));
assert.deepEqual(googleQueries(profile([ordinaryLike, spaceLike, spaceDislike])), googleQueries(base));
assert.ok(!googleQueries(profile([ordinaryLike, spaceLike, buildingLike], "preteens")).some(query => query.startsWith("kids ")));

function book(title, description, extra = {}) {
  return {
    id: title, source: "googleBooks", sourceId: title, title, description,
    creators: [title + " Author"], formats: ["book"], maturityBand: "kids",
    genres: ["Juvenile Fiction", "Picture Books"], themes: [], tones: [], characterDynamics: [],
    raw: { contentMaturity: "not_mature" },
    diagnostics: { googleBooksAudienceBand: "kids", googleBooksPublicationShape: "novel" },
    ...extra,
  };
}

const ordinary = book("Otters at the River", "Two animal friends keep each other company in this warm picture book about friendship.");
const astronaut = book("Star Trip", "A picture book follows a young astronaut exploring the solar system with friends.");
const inventor = book("Spare Parts", "This picture book follows a young inventor who builds a machine to help a friend.");
const titleOnly = book("Space Invention", "A picture book about a child finding quiet personal space.", {
  diagnostics: { queryText: "kids space and invention picture book", googleBooksAudienceBand: "kids" },
});
const manual = book("Spacecraft Technical Manual", "A reference handbook of spacecraft engineering and rocket propulsion.", {
  maturityBand: "adult", genres: ["Technology", "Reference"],
});
const youngerMature = book("Space for Older Readers", "A young adult novel about a mission to a space station.", {
  maturityBand: "teens", genres: ["Young Adult Fiction"],
});

const rows = [ordinary, astronaut, inventor, titleOnly, manual, youngerMature];
const scored = scoreCandidates(rows, mixed);
const bonus = title => scored.find(candidate => candidate.title === title).scoreBreakdown.kidsFocusedTopicMatch || 0;
assert.ok(bonus(astronaut.title) > 0);
assert.ok(bonus(inventor.title) > 0);
assert.equal(bonus(titleOnly.title), 0, "Search terms and titles cannot substitute for book evidence");
assert.equal(bonus(manual.title), 0);
assert.equal(bonus(youngerMature.title), 0);
assert.ok(scoreCandidates(rows, base).every(row => !row.scoreBreakdown.kidsFocusedTopicMatch));
const withAvoidance = profile([ordinaryLike, spaceLike, { action: "dislike", title: "A scary film", themes: ["monsters"] }]);
const frightening = book("Monster Astronauts", "In this picture book, a small child encounters monsters on a space station.");
assert.equal(scoreCandidates([frightening], withAvoidance)[0].scoreBreakdown.kidsFocusedTopicMatch, undefined);

const gated = applyKidsGoogleBooksPreScoringGate(rows, mixed);
assert.ok(gated.candidates.every(candidate => candidate.title !== manual.title && candidate.title !== youngerMature.title));
const selected = selectRecommendations(scoreCandidates(gated.candidates, mixed), mixed, 5).selected;
assert.deepEqual(new Set(selected.slice(0, 2).map(row => row.title)), new Set([astronaut.title, inventor.title]));
assert.ok(selected.some(row => row.title === ordinary.title), "Keep an eligible fallback alongside the focused titles");
assert.ok(selectRecommendations(scoreCandidates([ordinary], mixed), mixed, 5).selected.some(row => row.title === ordinary.title));

const creativeGalaxy = k2.cards.find(card => card.title === "Creative Galaxy");
assert.ok(creativeGalaxy);
const makingLike = {
  action: "like",
  title: creativeGalaxy.title,
  themes: creativeGalaxy.tags.filter(tag => tag.startsWith("theme:")).map(tag => tag.slice(6)),
  format: "tv",
};
const discoveryProfile = profile([ordinaryLike, spaceLike, makingLike]);
assert.deepEqual(likedKidsFocusedTopics(discoveryProfile), ["space", "invention"]);
const libraryQueries = taste => {
  const plan = buildSearchPlan(taste, { openLibrary: true }).sourcePlans.find(row => row.source === "openLibrary");
  return buildOpenLibraryQueryPlansForRegression(plan, taste, openLibraryProfileForAgeBand("kids")).map(row => row.query);
};
assert.deepEqual(libraryQueries(discoveryProfile).slice(0, 2), ["astronaut juvenile fiction", "inventor juvenile fiction"]);
assert.deepEqual(libraryQueries({
  ...discoveryProfile, diagnostics: { ...discoveryProfile.diagnostics, forceKidsCleanCandidateShortfallExpansion: true },
}).slice(0, 2), ["solar system early readers", "engineering early readers"]);
assert.deepEqual(libraryQueries(profile([ordinaryLike, spaceSkip, { ...makingLike, action: "skip" }])), libraryQueries(base));
assert.ok(!libraryQueries(profile([ordinaryLike, spaceLike, spaceDislike])).some(query => query.includes("astronaut")));

const multipleSpaceBooks = Array.from({ length: 6 }, (_, index) =>
  book("Astronaut Adventure " + (index + 1),
    "This picture book follows a young astronaut who explores the solar system with funny friends and must fix her spacecraft."));
const balancedPool = [ordinary, ...multipleSpaceBooks, inventor, manual, youngerMature, titleOnly];
const balanced = selectRecommendations(
  scoreCandidates(applyKidsGoogleBooksPreScoringGate(balancedPool, discoveryProfile).candidates, discoveryProfile),
  discoveryProfile,
  5,
).selected;
assert.ok(multipleSpaceBooks.some(row => row.title === balanced[0]?.title));
assert.equal(balanced[1]?.title, inventor.title, "Several high-scoring space books should leave a top slot for eligible invention");
assert.equal(balanced.length, 5);
assert.ok(balanced.every(row => row.title !== manual.title && row.title !== youngerMature.title));

// Open Library sometimes provides a child-led synopsis and a juvenile
// subject without a picture-book label for the edition.
function catalogSpaceBook(title, description, subjects, diagnostics = {}) {
  return book(title, description, {
    source: "openLibrary",
    genres: subjects,
    raw: { subject: subjects, description },
    diagnostics,
  });
}
const youngAstronaut = catalogSpaceBook("I Want to Be an Astronaut",
  "A young child thinks about what it would be like to be an astronaut and go out on a mission into space.",
  ["Juvenile fiction", "Children's fiction", "Astronauts, fiction"]);
const academy = catalogSpaceBook("Astronaut Academy",
  "A former space hero goes to Astronaut Academy, where his friends help him fight a robot doppelganger.",
  ["Juvenile Fiction", "Graphic novels", "Teenagers", "Astronauts"]);
const queryOnlyAge = catalogSpaceBook("Station Training Manual",
  "An engineer presents a technical reference manual about work aboard a space station.",
  ["Astronauts", "Reference"], { queryText: "astronaut picture books ages 4–7" });
const olderGraphicNovel = catalogSpaceBook("Orbit Rescue",
  "A middle grade graphic novel about an astronaut team on an adventure to save a space station.",
  ["Juvenile Fiction", "Graphic novels", "Ages 8–12"]);
const sparseSpacePool = [academy, olderGraphicNovel, youngAstronaut, queryOnlyAge, ordinary, inventor];
const selectSpace = (rows, taste = discoveryProfile) =>
  selectRecommendations(scoreCandidates(rows, taste), taste, 7).selected.map(candidate => candidate.title);
const spaceResults = selectSpace(sparseSpacePool);
assert.equal(spaceResults[0], youngAstronaut.title, "A child-led catalog record should outrank an older space comic");
assert.ok(spaceResults.indexOf(academy.title) > 0 && spaceResults.indexOf(olderGraphicNovel.title) > 0,
  "Eligible older titles remain available lower in the list");
assert.ok(!spaceResults.includes(queryOnlyAge.title), "Query age labels cannot admit a reference manual");
assert.ok(!selectSpace(sparseSpacePool, base).includes(youngAstronaut.title),
  "An unrelated K–2 profile does not activate focused catalog admission");
assert.ok(selectSpace([academy, ordinary]).includes(academy.title),
  "Keep an eligible space fallback if there is no stronger age match");

// Changing a title to a formerly preferred series name does not outweigh
// independent evidence supplied by the catalog and the reader's swipes.
const meadow = book("Meadow Neighbors", "A gentle picture book about animal friends caring for one another in a meadow.");
const forest = book("Forest Neighbors", "A gentle picture book about animal friends caring for one another in a forest.");
const chooseFallback = (candidateTitle) => {
  const [preferred, renamed] = scoreCandidates([
    meadow,
    { ...forest, title: candidateTitle },
  ], base).sort((a, b) => Number(b.id === meadow.id) - Number(a.id === meadow.id));
  preferred.score += 2;
  return selectRecommendations([preferred, renamed], base, 1).selected[0]?.id;
};
assert.equal(chooseFallback(forest.title), meadow.id);
assert.equal(chooseFallback("Franklin in the Forest"), meadow.id,
  "A formerly boosted name cannot flip the result when the underlying evidence is unchanged");

const avoidMonsters = profile([
  ordinaryLike,
  { action: "dislike", title: "A scary show", themes: ["monsters"] },
]);
const scaryFallback = book("Little Bear's Monster Night",
  "This picture book follows animal friends who face frightening monsters in a meadow.");
const gentleFallback = book("The Meadow Walk",
  "This picture book follows animal friends who walk together through a meadow.");
assert.equal(selectRecommendations(scoreCandidates([scaryFallback, gentleFallback], avoidMonsters), avoidMonsters, 1)
  .selected[0]?.title, gentleFallback.title, "A named series cannot outweigh a documented Dislike");

const olderFallback = book("The Forest Circle",
  "This middle grade novel for ages 8–12 follows animal friends on an adventure in a forest.");
assert.equal(selectRecommendations(scoreCandidates([olderFallback, meadow], base), base, 1)
  .selected[0]?.title, meadow.title, "Prefer the catalog picture book for the K–2 reader");

const magicReader = profile([ordinaryLike, {
  action: "like", title: "A Magical Read-Aloud", themes: ["magic"], format: "book",
}]);
const laterAdventure = book("The Museum Key",
  "In their third magical adventure, sixth graders rescue a friend after a museum exhibit comes to life.",
  { genres: ["Juvenile Fiction", "Fantasy"] });
const statedOlderAudience = book("The Moonlit Castle",
  "Friends practice magic in this adventure for ages 8–12.",
  { genres: ["Juvenile Fiction"] });
const widerPictureBook = book("Maya's Big Visit",
  "A picture book for ages 4–8. Maya uses magic to welcome a group of sixth graders to her school.");
const schoolVisit = book("Milo's Museum Trip",
  "In an illustrated picture book, a sixth grader shares a magic trick on a museum visit.");
const fallbackPool = [
  laterAdventure,
  { ...laterAdventure, id: "museum-ol", title: "The Museum Door", source: "openLibrary",
    raw: { subject: ["Juvenile Fiction"] } },
  statedOlderAudience,
  widerPictureBook,
  schoolVisit,
];
const fallback = selectRecommendations(scoreCandidates(fallbackPool, magicReader), magicReader);
assert.deepEqual(new Set(fallback.selected.map(row => row.title)), new Set([widerPictureBook.title, schoolVisit.title]));
assert.equal(fallback.rejectedReasons.k2_older_middle_grade_fallback, 3,
  "Older catalog records cannot fill an underfilled K–2 slate across sources.");
assert.deepEqual(selectRecommendations(scoreCandidates([laterAdventure], magicReader), magicReader).selected, [],
  "An older continuation cannot become the only fallback.");
assert.ok(selectRecommendations(scoreCandidates([{ ...laterAdventure, source: "mock", maturityBand: undefined }], profile([
  { action: "like", title: "Magic Show", themes: ["magic"] },
], "preteens")), profile([{ action: "like", title: "Magic Show", themes: ["magic"] }], "preteens"))
  .selected.some(row => row.title === laterAdventure.title), "The fallback age gate applies only to K–2.");

const bathtub = book("Benny's Blocky Bathtub Blunder",
  "In this picture book, two animal friends build a bathtub. It leaks, so they turn their failed design into an invention, a water slide.");
const gadget = book("The Awesome, Impossible, Unstoppable Gadget",
  "In this picture book, Trixie attends invention camp and uses the gadget she invents to save the day.");
const shallowGadget = book("The Secret Gadget",
  "This picture book follows two friends who settle an argument.", {
    diagnostics: { queryText: "kids invention picture book" },
  });
const olderInventor = book("The Station Workshop",
  "An ages 8–12 middle-grade story about friends who invent robots for a space station.",
  { genres: ["Juvenile Fiction", "Middle Grade"] });
const otherReadAlouds = ["Meadow Friends", "River Picnic", "Hedgehog Helpers", "Forest Walk", "Otter Cove", "Puppy Parade"].map(title => book(title,
  "This picture book follows two animal friends on a gentle adventure."));
const crowdedPool = [youngAstronaut, bathtub, gadget, shallowGadget, olderInventor, ...otherReadAlouds];
const selectCrowded = (taste, limit = 10) => {
  const scored = scoreCandidates(crowdedPool, taste);
  for (const row of scored) if (row.title !== gadget.title) row.scoreBreakdown.positiveTasteMatch += 80;
  return selectRecommendations(scored, taste, limit).selected.map(row => row.title);
};
const crowdedTop = selectCrowded(discoveryProfile).slice(0, 5);
assert.equal(crowdedTop[0], youngAstronaut.title);
assert.equal(crowdedTop[1], bathtub.title);
assert.equal(crowdedTop[4], gadget.title, "An age-appropriate invention alternative should make the top five");
assert.ok(!selectCrowded(spaceOnly).slice(0, 5).includes(gadget.title),
  "A space Like alone does not activate a second invention slot");
assert.deepEqual(selectCrowded(discoveryProfile, 2), [youngAstronaut.title, bathtub.title]);

console.log("PASS: K–2 focused retrieval and ranking use real Likes, documented book themes, and existing age gates.");
