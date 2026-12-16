import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const compile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText;
require.extensions[".ts"] = (module, filename) => module._compile(compile(readFileSync(filename, "utf8")), filename);

const { cardIdentityKey, cardCategoryFromTags } = require("../data/swipeDecks/cardMetadata.ts");
const { buildTasteProfile } = require("../app/recommender-v2/tasteProfile.ts");
const { scoreCandidates } = require("../app/recommender-v2/score.ts");
const screen = readFileSync(new URL("../screens/SwipeDeckScreen.tsx", import.meta.url), "utf8");
const start = screen.indexOf("function formatFromTagsForV2");
const end = screen.indexOf("type TwentyQAxis", start);
assert.ok(start >= 0 && end > start);
const convert = new Function(
  "cardIdentityKey",
  "cardCategoryFromTags",
  compile(screen.slice(start, end)) + "\nreturn swipeHistoryToV2Signals;",
)(cardIdentityKey, cardCategoryFromTags);

const card = {
  title: "A Gentle Journey",
  genre: "Fantasy",
  author: "Test Studio",
  tags: ["media:movie", "vibe:Cozy", "mood:Whimsical", "tone:Fast-paced", "cozy", "cozy magic", "fast paced", "theme:friendship"],
  output: { genre: ["fantasy"], vibes: [" CoZy ", "fast paced", "hopeful"] },
  semantic: { toneTraits: ["gentle_humor", "whimsical", " "] },
};
const convertOne = (direction, source = card) => convert([{ card: source, direction }])[0];
const profile = (signal) => buildTasteProfile({ ageBand: "adult", signals: [signal] });
const liked = convertOne("like");
assert.deepEqual(liked.tones, ["cozy", "whimsical", "fast-paced", "hopeful", "gentle humor"]);
assert.deepEqual(liked.genres, ["Fantasy"]);
assert.deepEqual(liked.themes, ["friendship"]);
assert.deepEqual(liked.tags, ["movie", "cozy magic", "friendship"]);

const likedProfile = profile(liked);
assert.equal(likedProfile.tone.find(({ value }) => value === "cozy").weight, 1);
assert.ok(!likedProfile.themes.some(({ value }) => value === "cozy"));
const dislikedProfile = profile(convertOne("dislike"));
assert.ok(!dislikedProfile.tone.length);
assert.equal(dislikedProfile.avoidSignals.find(({ value }) => value === "cozy").weight, -1);
const skippedProfile = profile(convertOne("skip"));
assert.ok(!skippedProfile.tone.length && !skippedProfile.avoidSignals.length);
assert.deepEqual(convertOne("like", { title: "Legacy Card", tags: ["dark", "genre:mystery"] }).tags, ["dark", "mystery"]);

function candidate(id, description) {
  return {
    id, source: "openLibrary", sourceId: id, title: id, creators: ["Test Author"],
    description, genres: ["Fantasy"], formats: ["book"], themes: [], tones: [],
    characterDynamics: [], raw: { description, subject: ["Fantasy"] }, diagnostics: {},
  };
}
const books = [
  candidate("Matching Tone", "A cozy, whimsical fantasy about an orphan who discovers an old castle."),
  candidate("Neutral Tone", "A fantasy about an orphan who discovers an old castle."),
];
const [cozyMatch, neutralMatch] = scoreCandidates(books, likedProfile);
assert.ok(cozyMatch.score > neutralMatch.score, "A Like must lift the candidate with matching tone.");
const disliked = scoreCandidates(books, dislikedProfile);
const cozyDislike = disliked.find(book => book.id === "Matching Tone");
const neutralDislike = disliked.find(book => book.id === "Neutral Tone");
assert.ok(cozyDislike.score < neutralDislike.score, "A Dislike must lower the candidate with matching tone.");
assert.ok(cozyDislike.matchedSignals.includes("avoidSignalPenalty:precise:cozy"), "A Dislike must contribute a tone penalty.");
assert.ok(!neutralDislike.matchedSignals.some(signal => signal.endsWith(":cozy")));
const [cozySkip, neutralSkip] = scoreCandidates(books, skippedProfile);
assert.equal(cozySkip.score, neutralSkip.score, "A Skip must leave the candidates tied.");
console.log("PASS: Swipe vibe and tone metadata affect scoring with one vote per label, and Skips stay neutral.");
