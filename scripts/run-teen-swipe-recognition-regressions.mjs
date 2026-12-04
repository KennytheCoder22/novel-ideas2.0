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

const { shouldOfferEarlyRecommendations } = require("../screens/swipe/earlyRecommendations.ts");
const { selectRecognizableTeenCard } = require("../screens/swipe/teenRecognitionQueue.ts");

const unknown = { title: "Unknown film", genre: "Comedy", tags: ["media:movie"] };
const sherlock = { title: "Sherlock", tags: ["media:tv"] };
const enola = { title: "Enola Holmes", tags: ["media:movie"] };
const minecraft = { title: "Minecraft", tags: ["media:game"] };
const spiderVerse = { title: "Spider-Man: Into the Spider-Verse", tags: ["media:movie"] };
const homecoming = { title: "Spider-Man: Homecoming", tags: ["media:movie"] };

const skip = (card) => ({ direction: "skip", card });
const dislike = (card) => ({ direction: "dislike", card });
const like = (card) => ({ direction: "like", card });
const unknownSwipes = Array.from({ length: 4 }, (_, i) => skip({ ...unknown, title: "Unknown film " + i }));

test("recognition picks begin after four recent skips or dislikes", () => {
  assert.equal(selectRecognizableTeenCard([minecraft], unknownSwipes.slice(0, 3)), null);
  assert.equal(selectRecognizableTeenCard([unknown, sherlock], unknownSwipes), sherlock);
  assert.equal(selectRecognizableTeenCard([sherlock], [
    ...unknownSwipes.slice(1), dislike(enola),
  ]), sherlock);
});

test("recognition picks yield to normal selection immediately after a like", () => {
  assert.equal(selectRecognizableTeenCard([sherlock], [...unknownSwipes, like(minecraft)]), null);
  assert.equal(selectRecognizableTeenCard([sherlock], [
    unknownSwipes[0], like(minecraft), unknownSwipes[1], like(homecoming), unknownSwipes[2],
  ]), null);
});

test("recognition picks explore a different lane and medium after repeated skips or dislikes", () => {
  assert.equal(selectRecognizableTeenCard([enola, minecraft], [
    ...unknownSwipes.slice(1), dislike(sherlock),
  ]), minecraft);
  assert.equal(selectRecognizableTeenCard([enola, sherlock], unknownSwipes), sherlock);
  assert.equal(selectRecognizableTeenCard([sherlock, minecraft], [
    ...unknownSwipes.slice(1), skip(enola),
  ]), minecraft);
});

test("recent variants and unavailable cards are never introduced by the recognition pick", () => {
  const history = [skip(spiderVerse), ...unknownSwipes];
  assert.equal(selectRecognizableTeenCard([homecoming, sherlock], history), sherlock);
  assert.equal(selectRecognizableTeenCard([homecoming, unknown], history), null);
  assert.equal(selectRecognizableTeenCard([], history), null);
});

const skips = (count) => Array.from({ length: count }, () => skip(unknown));

test("YVHS offers early results after twelve consecutive skips and at least four ratings with a like", () => {
  const ratings = [like(sherlock), dislike(enola), like(minecraft), dislike(homecoming)];
  assert.equal(shouldOfferEarlyRecommendations("yvhs", 2, 4, [...ratings, ...skips(11)]), false);
  assert.equal(shouldOfferEarlyRecommendations("yvhs", 2, 4, [...ratings, ...skips(12)]), true);
  assert.equal(shouldOfferEarlyRecommendations("y", 2, 4, [...ratings, ...skips(12)]), true);
  assert.equal(shouldOfferEarlyRecommendations(undefined, 2, 4, [...ratings, ...skips(12)]), false);
  assert.equal(shouldOfferEarlyRecommendations("another-library", 2, 4, [...ratings, ...skips(12)]), false);
  assert.equal(shouldOfferEarlyRecommendations("yvhs", 1, 3, [...ratings.slice(1), ...skips(12)]), false);
  assert.equal(shouldOfferEarlyRecommendations("yvhs", 0, 5, [...Array(5).fill(dislike(enola)), ...skips(12)]), false);
});

test("early results remain optional and a new rating breaks the skip streak", () => {
  const source = readFileSync(new URL("../screens/SwipeDeckScreen.tsx", import.meta.url), "utf8");
  const ratings = [like(sherlock), dislike(enola), like(minecraft), dislike(homecoming)];
  const history = [...ratings, ...skips(12)];
  assert.equal(shouldOfferEarlyRecommendations("yvhs", 2, 4, history), true);
  assert.equal(shouldOfferEarlyRecommendations("yvhs", 2, 5, [...history, dislike(spiderVerse)]), false);
  assert.match(source, /onPress=\{\(\) => setEarlyRecommendationsRequested\(true\)\}/);
  assert.match(source, /const shouldRunRecommendations = isDone \|\| earlyRecommendationsRequested;/);
  assert.match(source, /if \(!shouldRunRecommendations\) return;\s+if \(autoSearched\) return;\s+setAutoSearched\(true\);\s+runAutoRecommendations\(\);/);
  assert.match(source, /setAutoSearched\(false\);\s+setForceRecommendationsView\(false\);\s+setEarlyRecommendationsRequested\(false\);/);
});

test("modeling the reported sparse YVHS profile offers early results by card 43", () => {
  const prefix = [like(sherlock), ...skips(7), like(enola), ...skips(7), like(minecraft), ...skips(6), like(spiderVerse), ...skips(6), like(homecoming)];
  assert.equal(prefix.length, 31);
  assert.equal(shouldOfferEarlyRecommendations("yvhs", 5, 5, [...prefix, ...skips(11)]), false);
  assert.equal(shouldOfferEarlyRecommendations("yvhs", 5, 5, [...prefix, ...skips(12)]), true);
});
