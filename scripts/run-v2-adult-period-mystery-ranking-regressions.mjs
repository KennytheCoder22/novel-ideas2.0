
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

const { buildTasteProfile } = require("../app/recommender-v2/tasteProfile.ts");
const { selectRecommendations } = require("../app/recommender-v2/select.ts");
const { runRecommenderV2 } = require("../app/recommender-v2/engine.ts");
const { sourceAdapters } = require("../app/recommender-v2/sources/index.ts");
const { analyzeGoogleBooksVolumeForAudit } = require("../app/recommender-v2/sources/googleBooksSource.ts");

const swipe = (title, genres, action = "like") => ({ title, action, genres, format: "book" });
const period = swipe("A House of Kings", ["historical drama", "historical"]);
const gothic = swipe("An Unquiet House", ["gothic romance", "mystery", "romance"]);
const romance = swipe("The Duke's Proposal", ["historical romance"]);
const crime = swipe("The Long Night", ["crime", "thriller"]);
const profile = signals => buildTasteProfile({ ageBand: "adult", signals });

function candidate(title, score, description, subjects, rawExtra = {}) {
  return {
    id: title, source: "openLibrary", title, creators: ["Author of " + title], formats: ["book"],
    score, description, genres: subjects, themes: subjects, tones: [], characterDynamics: [],
    matchedSignals: [], rejectedReasons: [],
    scoreBreakdown: { sourceQualityRelevance: 3, positiveTasteMatch: 7, genreFacetMatch: 8, ageBandSuitability: 1, ageTeenSuitability: 1 },
    diagnostics: { metadataBackedMatchedLikedSignals: ["historical", "mystery", "romance"] },
    sourceId: title, publicationYear: 2025,
    raw: { subject: subjects, description, ...rawExtra },
  };
}

const marriage = candidate("The Earl's Promise", 45,
  "An estranged wife returns to her husband's estate, and together they must decide whether to rekindle their marriage.",
  ["Fiction, Romance, Historical, Regency", "Historical Fiction", "Romance", "Marriage"]);
const marriageTwo = candidate("Roses at Daybreak", 33,
  "A Civil War heiress falls in love with an adventurer and chooses between her first love and her family's estate.",
  ["Historical Fiction", "Romance Fiction"]);
const presentDay = candidate("Dead Line", 42,
  "A police detective investigates a murder in a bleak present-day city. An old friend knows the victim, and the mystery keeps the city awake.",
  ["Mystery", "Crime Fiction"], { first_publish_year: 1934, queryText: "historical period mystery" });
const manor = candidate("The Locked Door", 21,
  "The host of a festive house party is found dead in a room locked from the inside. An inspector investigates the suspects to solve the murder mystery.",
  ["Mystery Fiction", "Crime", "Historical Fiction"]);
const dated = candidate("The Telegram", 18,
  "Set in 1926, a detective investigates the murder of a guest and follows a trail of clues through the village.",
  ["Historical Fiction", "Detective Fiction"]);
const mixed = candidate("The Last Waltz", 36,
  "In Victorian London a young woman and her new husband investigate a murder, interrogating suspects and following a trail of clues through a house full of secrets.",
  ["Historical Fiction", "Historical Romance", "Romance", "Detective Fiction", "Mystery"]);
const books = [marriage, presentDay, mixed, marriageTwo, manor, dated];
const ranked = (signals, limit, slate = books) => {
  const copy = structuredClone(slate);
  const result = selectRecommendations(copy, profile(signals), limit);
  return result.selected.map(book=>book.title);
};

assert.deepEqual(ranked([period, gothic], 6), [manor.title, presentDay.title, mixed.title, dated.title, marriage.title, marriageTwo.title],
  "Period and traditional house-party mysteries take the competing historical romance slots, preserving the other positions.");
assert.deepEqual(ranked([period, gothic], 1), [manor.title], "The preference applies before limiting the slate.");
assert.deepEqual(ranked([period, gothic, romance], 6), books.map(book=>book.title),
  "An independent historical romance Like preserves the incoming order.");
assert.deepEqual(ranked([period, { ...gothic, action: "skip" }], 6), ranked([period], 6), "A Skip cannot supply mystery interest.");
const withoutPeriod = ranked([gothic, crime], 6);
assert.deepEqual(withoutPeriod, books.map(book=>book.title).filter(title=>withoutPeriod.includes(title)), "Mystery Likes alone do not activate a preference for period settings.");
assert.deepEqual(ranked([period, gothic], 2, [marriage, marriageTwo]), [marriage.title, marriageTwo.title],
  "Eligible romances can fill the list where a period mystery is unavailable.");
console.log("PASS: Adult period mystery preference respects swipe evidence, publication metadata, and unrelated slate positions.");

const recoveryRomance = (title, number) => {
  const key = "/works/OL" + number + "W";
  const author = "Test Author " + number;
  const description = "In Regency England, an estranged wife returns to her husband's estate. A secret threatens their family, and the couple must decide whether to rekindle their marriage.";
  const subjects = ["Fiction, Romance, Historical, Regency", "Marriage", "Historical Fiction", "Romance"];
  return {
    key, id: key, title, authors: [author], description, formats: ["book"], genres: subjects, subject: subjects,
    queryText: "historical drama novel", queryFamily: "historical",
    rawOpenLibraryDoc: { key, title, author_name: [author], description, subject: subjects },
  };
};

const recoveryMystery = (title, id, description) => {
  const volumeInfo = {
    title, authors: ["Test Author " + id], description, categories: ["Fiction"], printType: "BOOK",
    publisher: "Test Fiction Press", publishedDate: "2025-03-01", pageCount: 300,
  };
  const audit = analyzeGoogleBooksVolumeForAudit(volumeInfo, { id, volumeInfo });
  return {
    id, title, authors: volumeInfo.authors, description, genres: volumeInfo.categories, formats: ["book"], volumeInfo,
    publicationYear: audit.publicationYear, googleBooksPublicationShape: audit.publicationShape,
    googleBooksPublicationShapeEvidence: audit.publicationShapeEvidence,
    googleBooksStoryLevelNarrativeEvidence: audit.storyLevelNarrativeEvidence,
    googleBooksNarrativeConfidence: audit.narrativeConfidence,
    googleBooksUnknownShapeEligibility: audit.unknownShapeEligibility,
    googleBooksUnknownShapeRejectedReason: audit.unknownShapeRejectedReason,
    queryText: "historical mystery", queryFamily: "historical",
  };
};

const originalRows = [
  recoveryRomance("The Duchess Returns", 301),
  recoveryRomance("Letters from the Earl", 302),
  recoveryRomance("An Unexpected Marriage", 303),
];
const recoveryRows = [
  recoveryRomance("An Old Promise", 304),
  recoveryRomance("The Baroness's Secret", 305),
  recoveryRomance("An Affair of the Heart", 306),
];
const mysteries = [
  recoveryMystery("Murder at the House Party", "manor",
    "Set in 1926, the host of a country house party is found dead in a room locked from the inside. An inspector investigates the murder, interviews the suspects and follows a trail of clues to discover the killer's identity."),
  recoveryMystery("The Dockside Clue", "docks",
    "In Victorian London, an inspector investigates a murder on the docks. The detective follows a trail of clues through the city, where the suspects will do anything to keep their secrets buried."),
];

const fixture = (source, rows) => ({
  source, status: "succeeded", rawItems: structuredClone(rows),
  diagnostics: { source, status: "succeeded", attempted: true, rawCount: rows.length },
});

sourceAdapters.openLibrary = {
  search: async (_plan, { profile: requestProfile }) => fixture("openLibrary",
    requestProfile.diagnostics.forceAdultPostFinalEligibilityRecovery ? recoveryRows : originalRows),
};
sourceAdapters.googleBooks = { search: async () => fixture("googleBooks", mysteries) };

const recovered = await runRecommenderV2({
  ageBand: "adult", deckKey: "adult", limit: 10,
  signals: [period, gothic], requestId: "period-recovery-regression", diversitySeed: "period-recovery-regression",
  enabledSources: { openLibrary: true, googleBooks: true, mock: false, kitsu: false, comicVine: false, nyt: false, localLibrary: false },
});
const recovery = recovered.diagnostics.sources.find(source => source.source === "openLibrary");
assert.ok(recovery.adultPostFinalRecoveryTriggered);
assert.ok(recovery.postFinalEligibilityRecoveryEnteredScoringTitles.includes(recoveryRows[0].title));
assert.equal(recovery.adultPostFinalRecoveryNoWorseningGuardPassed, true);
assert.deepEqual(recovery.adultPostFinalRecoveryMissingInitialTitles, [], "The recovery guard keeps the original Open Library books.");
const recoveredTitles = recovered.items.map(book => book.title);
assert.equal(recoveredTitles.length, 5, "Recovery must exercise the five-book cap.");
assert.deepEqual(new Set(recoveredTitles), new Set([...originalRows, ...mysteries].map(book => book.title)));
assert.deepEqual(new Set(recoveredTitles.slice(0, 2)), new Set(mysteries.map(book => book.title)),
  "Recovery must keep both period mysteries ahead of the retained historical romances.");
console.log("PASS: Adult recovery keeps the period mysteries ahead of the historical romances after the five-book cap.");
