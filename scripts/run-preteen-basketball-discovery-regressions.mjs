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

const { deck36 } = require("../data/swipeDecks/36.ts");
const { cardCategoryFromTags, cardIdentityKey } = require("../data/swipeDecks/cardMetadata.ts");
const { selectPreteenBasketballCard } = require("../screens/swipe/preteenBasketballQueue.ts");

const candidates = deck36.cards.filter(card => card.tags.includes("theme:basketball"));
assert.equal(candidates.length, 4);
assert.equal(new Set(candidates.map(cardIdentityKey)).size, candidates.length);
assert.ok(candidates.every(card => card.tags.includes("age:36")));
assert.deepEqual(new Set(candidates.map(cardCategoryFromTags)), new Set(["books", "movies", "games"]));

const byTitle = title => {
  const card = deck36.cards.find(entry => entry.title === title);
  assert.ok(card, title);
  return card;
};
const movie = byTitle("Space Jam: A New Legacy");
const game = byTitle("NBA 2K Playgrounds 2");
const graphicNovel = byTitle("The Crossover: Graphic Novel");
const regular = ["Dog Man", "Toy Story 4", "Luca", "Paddington", "Goosebumps", "The Bad Guys"].map(byTitle);
const swipe = (card, direction = "like") => ({ card, direction });
const opening = regular.slice(0, 4).map(card => swipe(card));
const continueSwiping = regular.slice(4).map(card => swipe(card));
const available = [graphicNovel, movie, game];

assert.equal(selectPreteenBasketballCard(available, opening.slice(0, 3)), null);
assert.equal(selectPreteenBasketballCard(available, opening), movie);
assert.equal(selectPreteenBasketballCard([graphicNovel, game, movie], opening), game);
assert.equal(selectPreteenBasketballCard([graphicNovel], opening), graphicNovel, "Books-only configuration still has a discovery card");
assert.equal(selectPreteenBasketballCard([], opening), null, "Media filters and deck exhaustion take precedence");

for (const action of ["skip", "dislike"]) {
  assert.equal(selectPreteenBasketballCard([game, graphicNovel], [...opening, swipe(movie, action), ...continueSwiping]), null,
    "No additional discovery without a basketball Like");
}
const withBasketballLike = [...opening, swipe(movie)];
assert.equal(selectPreteenBasketballCard([game], [...withBasketballLike, continueSwiping[0]]), null,
  "Separate discovery cards by at least two regular cards");
assert.equal(selectPreteenBasketballCard([graphicNovel, game], [...withBasketballLike, ...continueSwiping]), graphicNovel);
assert.equal(selectPreteenBasketballCard([movie], [...opening, swipe(movie), ...continueSwiping]), null, "A second discovery requires another medium");
assert.equal(selectPreteenBasketballCard([game], [...withBasketballLike, ...continueSwiping, swipe(graphicNovel)]), null);

console.log("PASS: Pre-Teen basketball cards surface early, honor media settings, and follow a Like with a different medium.");
