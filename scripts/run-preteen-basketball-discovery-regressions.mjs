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
assert.equal(candidates.length, 6);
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
    "Legacy options stay out of the follow-up after a Skip or Dislike");
}
const withBasketballLike = [...opening, swipe(movie)];
assert.equal(selectPreteenBasketballCard([game], [...withBasketballLike, continueSwiping[0]]), null,
  "Separate discovery cards by at least two regular cards");
assert.equal(selectPreteenBasketballCard([graphicNovel, game], [...withBasketballLike, ...continueSwiping]), graphicNovel);
assert.equal(selectPreteenBasketballCard([movie], [...opening, swipe(movie), ...continueSwiping]), null, "A second discovery requires another medium");
assert.equal(selectPreteenBasketballCard([game], [...withBasketballLike, ...continueSwiping, swipe(graphicNovel)]), null);


const mainlineGame = byTitle("NBA 2K26");
const classicMovie = byTitle("Space Jam");
const alternate = [movie, game, graphicNovel, mainlineGame, classicMovie];
const twoSwipes = regular.slice(0, 2).map(card => swipe(card, "skip"));
const widerOpening = regular.slice(0, 6).map(card => swipe(card, "skip"));

assert.equal(selectPreteenBasketballCard(alternate, twoSwipes.slice(0, 1)), null);
assert.equal(selectPreteenBasketballCard(alternate, twoSwipes), mainlineGame,
  "A flagship basketball card is available by the third card.");
assert.equal(selectPreteenBasketballCard([classicMovie, mainlineGame], twoSwipes), classicMovie,
  "The shuffled order of flagship cards is preserved.");
assert.equal(selectPreteenBasketballCard([graphicNovel, movie, game], twoSwipes), null,
  "With the new discovery cards disabled, the previous timing stays in effect.");
const skipped = [...twoSwipes, swipe(mainlineGame, "skip")];
const filler = widerOpening.slice(3);
assert.equal(selectPreteenBasketballCard(alternate, [...skipped, ...filler.slice(0, 2)]), null,
  "Wait for three other cards before a second attempt.");
assert.equal(selectPreteenBasketballCard(alternate, [...skipped, ...filler]), classicMovie,
  "Offer one different featured medium after a Skip.");
assert.equal(selectPreteenBasketballCard([mainlineGame, game, graphicNovel], [...skipped, ...filler]), null,
  "A Skip does not force a second card from the same medium or an unfeatured card.");
assert.equal(selectPreteenBasketballCard(alternate, [...twoSwipes, swipe(mainlineGame, "dislike"), ...filler]), null);
assert.equal(selectPreteenBasketballCard(alternate, [...skipped, ...filler, swipe(classicMovie, "skip"), ...filler]), null,
  "Stop after two basketball exposures.");

console.log("PASS: Pre-Teen basketball cards surface early, honor media settings, and space out follow-ups across media.");
