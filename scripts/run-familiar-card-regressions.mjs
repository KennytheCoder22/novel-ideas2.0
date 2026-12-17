import assert from "node:assert/strict";
import { test } from "node:test";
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

const { canFindFamiliarCard, familiarChoices, filterChoices } = require("../screens/swipe/familiarCards.ts");
const { shouldOfferEarlyRecommendations } = require("../screens/swipe/earlyRecommendations.ts");
const screen = readFileSync(new URL("../screens/SwipeDeckScreen.tsx", import.meta.url), "utf8");
const skips = n => Array.from({ length: n }, () => ({ direction: "skip" }));
const like = { direction: "like" };
const dislike = { direction: "dislike" };

test("help is optional after seven Skips in a rolling window of eight", () => {
  assert.equal(canFindFamiliarCard(skips(6)), false);
  assert.equal(canFindFamiliarCard(skips(7)), true);
  assert.equal(canFindFamiliarCard([...skips(3), like, ...skips(4)]), true);
  assert.equal(canFindFamiliarCard([...skips(3), dislike, like, ...skips(4)]), false);
  assert.equal(canFindFamiliarCard(Array(7).fill(dislike)), false);
  assert.equal(canFindFamiliarCard([...skips(7), ...Array(5).fill(like)]), true);
  assert.equal(canFindFamiliarCard([]), false);
});

test("only remaining titled cards can be picked, without mutating the shuffled deck", () => {
  const current = { id: "a", title: "A" };
  const other = { title: "B" };
  const cards = Object.freeze([current, { ...current }, other, { prompt: "A question" }]);
  assert.deepEqual(familiarChoices(cards, current).map(x => x.card), [other]);
  assert.deepEqual(familiarChoices([current], current), []);
  assert.deepEqual(familiarChoices([other], current).map(x => x.card), [other]);
});

test("title search tolerates accents, punctuation and spacing and respects the media filter", () => {
  const movie = { title: "Café · Night", tags: ["media:movie"] };
  const book = { title: "Cafe Night" };
  const options = familiarChoices([movie, book], { title: "Other" });
  assert.equal(filterChoices(options, "cafe night").length, 2);
  assert.equal(filterChoices(options, "CAFÉ", "movies")[0].card, movie);
  assert.equal(filterChoices(options, "cafenight", "books")[0].card, book);
  assert.deepEqual(filterChoices(options, "night", "games"), []);
  assert.deepEqual(filterChoices(options, "absent"), []);
});

test("choosing a title replaces only the current presentation until an ordinary swipe", () => {
  const start = screen.indexOf("  const currentCard: SwipeDeckCard | null = useMemo(() => {");
  const end = screen.indexOf("  // Always keep the ref", start);
  assert.ok(start > 0 && end > start);
  const body = screen.slice(start, end).split("useMemo(() => {")[1].split("}, [shouldRunRecommendations")[0];
  const run = new Function("shouldRunRecommendations", "pickedCard", "remainingCards",
    "selectTwentyQCard", "deckKey", "tagCounts", "recentCardKeys", "recentCards", "swipeHistory", "activeTwentyQObjective", body);
  const current = { title: "A" }, picked = { title: "B" };
  const choices = [current, picked];
  const normal = () => current;
  assert.equal(run(false, null, choices, normal), current);
  assert.equal(run(false, picked, choices, normal), picked);
  assert.equal(run(false, picked, [current], normal), current);
  assert.equal(run(true, picked, choices, normal), null);
  assert.match(screen, /onPick=\{setPickedCard\}/);
  assert.match(screen, /function nextCard[^\n]*\s+setPickedCard\(null\)/);
  assert.match(screen, /setPickedCard\(null\);\s+setSwipeHistory\(\[\]\)/);
  assert.deepEqual(choices, [current, picked]);
});

test("finding a familiar card and using YVHS early results remain independent", () => {
  const h = [like, dislike, like, dislike, ...skips(12)];
  assert.equal(canFindFamiliarCard(h), true);
  assert.equal(shouldOfferEarlyRecommendations("yvhs", 2, 4, h), true);
  assert.equal(shouldOfferEarlyRecommendations("yvhs", 3, 5, [...h, like]), false);
  assert.equal(shouldOfferEarlyRecommendations(undefined, 2, 4, h), false);
});

test("replay all saved histories, keeping every vote and checking sparse profiles", () => {
  const { sessions } = require("./quality/study.json");
  const unlocked = {};
  let used = 0;
  for (const [key, { history }] of Object.entries(sessions)) {
    const actions = history.map(([, direction]) => ({ direction }));
    const first = actions.findIndex((_, index) => canFindFamiliarCard(actions.slice(0, index)));
    if (first >= 0) unlocked[key] = first;
    if (first < 0) continue;
    // A conservative what-if. Pick the next known title once and leave
    // all later actions in recorded order. This does not predict adoption.
    const i = actions.findIndex((a, index) => index >= first && a.direction === "skip");
    const j = actions.findIndex((a, index) => index > i && a.direction !== "skip");
    if (i < 0 || j < 0) continue;
    const cards = history.map(([title], index) => ({ id: String(index), title }));
    const choices = familiarChoices(cards.slice(i), cards[i]);
    const choice = filterChoices(choices, cards[j].title).find(item => item.card === cards[j]);
    assert.ok(choice, key);
    const shorter = [...history.slice(0, i), ...history.slice(j)];
    const rated = ([, direction]) => direction !== "skip";
    assert.deepEqual(shorter.filter(rated), history.filter(rated), key);
    used++;
  }
  assert.equal(Object.keys(sessions).length, 72);
  assert.equal(Object.keys(unlocked).length, 52);
  assert.equal(used, 51);
  assert.equal(unlocked["post386/Y1"], 8);
  assert.equal(unlocked["post386/T2"], 7);
  assert.equal(unlocked["post386/Y3"], 8);
  assert.equal(unlocked["post386/K1"], undefined);
});
