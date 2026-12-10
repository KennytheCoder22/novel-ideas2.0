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

const { k2 } = require("../data/swipeDecks/k2.ts");
const { selectK2DiscoveryCard } = require("../screens/swipe/k2DiscoveryQueue.ts");
const { cardCategoryFromTags, cardIdentityKey } = require("../data/swipeDecks/cardMetadata.ts");
const byTitle = title => {
  const card = k2.cards.find(entry => entry.title === title);
  assert.ok(card, title);
  return card;
};
const space = byTitle("Ready Jet Go!");
const invention = byTitle("Rosie Revere, Engineer");
const building = byTitle("Goodnight, Goodnight, Construction Site");
const ordinary = ["Froggy Gets Dressed", "Brown Bear, Brown Bear, What Do You See?", "Bluey", "The Very Hungry Caterpillar"];
const liked = ordinary.map(title => ({ card: byTitle(title), direction: "like" }));
const skip = card => ({ card, direction: "skip" });
const sparse = liked.map(({ card }) => skip(card));
const unrelated = liked[0].card;
const candidateCards = [unrelated, space, invention];

assert.equal(selectK2DiscoveryCard(candidateCards, sparse.slice(0, 3)), null,
  "Leave the opener and first few picks to the usual picker");
assert.equal(selectK2DiscoveryCard(candidateCards, liked), null,
  "An engaged reader with unrelated Likes stays on the regular queue");
assert.equal(selectK2DiscoveryCard(candidateCards, [...liked.slice(0, 2), ...sparse.slice(1)]), null,
  "Two positive unrelated signals avoid interrupting the normal deck even after skips");
assert.equal(selectK2DiscoveryCard(candidateCards, sparse), space, "Use the shuffled order to choose a discovery card");
assert.equal(selectK2DiscoveryCard([invention, space], sparse), invention, "Neither topic always comes first");
assert.equal(selectK2DiscoveryCard([invention], [...sparse, { card: space, direction: "like" }]), null,
  "Space out the discoveries");
assert.equal(selectK2DiscoveryCard([invention], [...sparse, skip(space)]), null);
assert.equal(selectK2DiscoveryCard([invention], [...liked.slice(0, 3), skip(space), liked[3]]), null,
  "A reader engaged with unrelated cards does not get a second discovery");
assert.equal(selectK2DiscoveryCard([invention], [...liked.slice(0, 3), skip(space), { card: building, direction: "like" }]),
  invention, "A Like for a building card is enough to explore the missing topic");
assert.equal(selectK2DiscoveryCard([invention], [...sparse.slice(0, 2), skip(space), ...sparse.slice(2)]),
  invention, "Repeated skips trigger a different topic");
assert.equal(selectK2DiscoveryCard([], sparse), null, "Only use available cards");
assert.equal(selectK2DiscoveryCard([byTitle("WALL·E")], [...sparse, { card: space, direction: "dislike" }, { card: invention, direction: "like" }]),
  null, "Do not force another discovery once both topics have been seen");

const discovery = k2.cards.filter(card => card.tags.some(tag => tag === "theme:space" || tag === "theme:invention"));
assert.equal(new Set(discovery.map(cardIdentityKey)).size, discovery.length);
for (const theme of ["theme:space", "theme:invention"]) {
  const cards = discovery.filter(card => card.tags.includes(theme));
  assert.ok(cards.length >= 3, "Topic coverage survives rotating individual cards");
  assert.ok(cards.every(card => card.tags.includes("age:k2")));
  assert.ok(cards.some(card => cardCategoryFromTags(card) === "books"));
  assert.ok(cards.some(card => cardCategoryFromTags(card) === "tv"));
}
assert.equal(cardCategoryFromTags(space), "tv");
assert.equal(cardCategoryFromTags(invention), "books");

console.log("PASS: K–2 discovery covers both topics, stays paced, and respects the available deck.");
