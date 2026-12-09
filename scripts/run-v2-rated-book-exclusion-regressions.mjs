
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");

function compile(source) {
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
}

require.extensions[".ts"] = (module, filename) => module._compile(compile(readFileSync(filename, "utf8")), filename);

let unexpectedFetches = 0;
globalThis.fetch = () => {
  unexpectedFetches++;
  throw new Error("Rated-book regression must run offline");
};
const { sourceAdapters } = require("../app/recommender-v2/sources/index.ts");
const { runRecommenderV2 } = require("../app/recommender-v2/engine.ts");
const { adaptLocalCollectionSourceRecord } = require("../lib/localCollection/presentation.ts");
const { cardCategoryFromTags, cardIdentityKey, swipeCardPerformanceIdentity } = require("../data/swipeDecks/cardMetadata.ts");
const { default: teenDeck } = require("../data/swipeDecks/ms_hs.ts");

const screen = readFileSync(new URL("../screens/SwipeDeckScreen.tsx", import.meta.url), "utf8");
const start = screen.indexOf("function formatFromTagsForV2");
const end = screen.indexOf("type TwentyQAxis", start);
assert.ok(start >= 0 && end > start);
const toSignals = new Function(
  "cardCategoryFromTags", "cardIdentityKey",
  compile(screen.slice(start, end)) + "\nreturn swipeHistoryToV2Signals;",
)(cardCategoryFromTags, cardIdentityKey);

const cardsById = new Map(teenDeck.cards.map(card => [swipeCardPerformanceIdentity(card), card]));
const bookCard = (title, author) => ({ title, author, tags: ["media:book", "dystopian", "survival"] });
const adventure = { card: bookCard("Scythe", "Neal Shusterman"), direction: "like" };
const hungerGames = bookCard("The Hunger Games", "Suzanne Collins");
const rows = [
  { localId: "hunger-games", title: "The Hunger Games /", author: "Collins, Suzanne, 1962-" },
  { localId: "catching-fire", title: "Catching Fire /", author: "Collins, Suzanne." },
  { localId: "hunger-games-other", title: "The Hunger Games /", author: "Other, Alice." },
].map(record => ({
  ...record,
  description: "A novel about friends who survive in a dystopian world while fighting for freedom.",
  shelvingLocation: "Sci-Fi & Dystopian",
  callNumber: "FIC COL",
}));

async function recommend(history, records, limit = 10, ignoreRatedState = false) {
  const original = sourceAdapters.localLibrary;
  const rawItems = records.map(record => adaptLocalCollectionSourceRecord(record));
  sourceAdapters.localLibrary = {
    search: async () => ({
      source: "localLibrary", status: "succeeded", rawItems,
      diagnostics: { source: "localLibrary", status: "succeeded", attempted: true, rawCount: rawItems.length },
    }),
  };
  try {
    const signals = toSignals(history);
    if (ignoreRatedState) for (const signal of signals) delete signal.bookAuthor;
    const result = await runRecommenderV2({
      requestId: "offline-rated-book-regression", diversitySeed: "rated-book-regression",
      ageBand: "teens", deckKey: "ms_hs", libraryId: "yvhs", limit, localLibraryCurationTrusted: true,
      enabledSources: { localLibrary: true, mock: false, googleBooks: false, openLibrary: false, kitsu: false, comicVine: false, nyt: false },
      signals,
    });
    assert.equal(unexpectedFetches, 0);
    return result;
  } finally {
    sourceAdapters.localLibrary = original;
  }
}

test("Liked and disliked book editions are removed before the result limit", async () => {
  for (const direction of ["like", "dislike"]) {
    const result = await recommend([adventure, { card: hungerGames, direction }], rows.slice(0, 2), 1);
    assert.deepEqual(result.items.map(item => item.sourceId), ["catching-fire"]);
    assert.equal(result.diagnostics.rejectedReasons.already_rated_book, 1);
    assert.equal(result.items[0].callNumber, "FIC COL");
  }
});

test("Skipped books and rated movie adaptations leave the book eligible", async () => {
  const movie = { ...hungerGames, author: "Lionsgate", tags: ["media:movie", "dystopian"] };
  for (const signal of [{ card: hungerGames, direction: "skip" }, { card: movie, direction: "like" }]) {
    const result = await recommend([adventure, signal], rows.slice(0, 1));
    assert.deepEqual(result.items.map(item => item.sourceId), ["hunger-games"]);
  }
});

test("A same-title book from a different known author remains eligible", async () => {
  const result = await recommend([adventure, { card: hungerGames, direction: "like" }], [rows[0], rows[2]]);
  assert.deepEqual(result.items.map(item => item.sourceId), ["hunger-games-other"]);
  assert.equal(result.diagnostics.rejectedReasons.already_rated_book, 1);
});

test("Missing author metadata falls back to the exact normalized title", async () => {
  for (const [card, record] of [
    [bookCard("The Hunger Games", undefined), rows[0]],
    [hungerGames, { ...rows[0], author: undefined }],
  ]) {
    const result = await recommend([adventure, { card, direction: "like" }], [record, rows[1]]);
    assert.deepEqual(result.items.map(item => item.sourceId), ["catching-fire"]);
  }
});

test("Catalog BOOK 1 matches the rated first book and excludes no sequels", async () => {
  const first = { ...rows[0], title: "The Hunger Games / BOOK 1" };
  const second = { ...rows[0], localId: "second", title: "The Hunger Games / BOOK 2" };
  const sequel = { ...rows[1], title: "Catching Fire / BOOK 2" };
  const likedFirst = [adventure, { card: hungerGames, direction: "like" }];
  for (const eligible of [second, sequel, { ...rows[2], title: first.title }]) {
    const result = await recommend(likedFirst, [first, eligible], 1);
    assert.deepEqual(result.items.map(item => item.sourceId), [eligible.localId]);
    assert.equal(result.diagnostics.rejectedReasons.already_rated_book, 1);
  }

  const likedSecond = [adventure, { card: bookCard(second.title, "Suzanne Collins"), direction: "like" }];
  const result = await recommend(likedSecond, [first, second], 1);
  assert.deepEqual(result.items.map(item => item.sourceId), [first.localId]);
  assert.equal(result.diagnostics.rejectedReasons.already_rated_book, 1);
});

if (process.argv[2]) {
  test("all four saved YVHS histories replay against captured catalog rows", async () => {
    const evidence = JSON.parse(readFileSync(process.argv[2], "utf8").replace(/^\uFEFF/, ""));
    const sessions = evidence.sessions.filter(({ raw }) => /^Y[1-4]$/.test(raw.id));
    assert.equal(sessions.length, 4);
    function catalogRecord({ title, synopsis }, cardText, localId) {
      const [, author, location] = cardText.split("\n");
      const [shelvingLocation, callNumber] = location.split(" • ");
      assert.ok(shelvingLocation && callNumber);
      return { localId, title, author, callNumber, shelvingLocation, description: synopsis };
    }
    const capturedBySession = sessions.map(({ raw }) => raw.rec.map((book, index) =>
      catalogRecord(book, book.card, raw.id + "-" + (index + 1))
    ));
    const explanationRetest = process.argv[4] && JSON.parse(readFileSync(process.argv[4], "utf8").replace(/^\uFEFF/, ""));
    const latestY3 = explanationRetest?.naturalRuns.find(run => run.id === "Y3");
    const numberedBook = latestY3?.results.recommendations.find(book => book.title === "The Hunger Games / BOOK 1");
    if (explanationRetest) assert.ok(numberedBook, "Saved catalog variant was not found");
    const numberedRecord = numberedBook && catalogRecord(numberedBook, numberedBook.resultText, "yvhs-book-1-observed");
    const combinedCatalog = [...new Map(
      [...capturedBySession.flat(), ...(numberedRecord ? [numberedRecord] : [])]
        .map(record => [[record.title, record.author].join("\0"), record]),
    ).values()];
    const summaries = [];
    for (const [index, { raw }] of sessions.entries()) {
      const history = raw.swipes.map(swipe => {
        const card = cardsById.get(swipe.isolatedEvent.cardId);
        assert.equal(card?.title, swipe.card[0]);
        return { card, direction: swipe.action.toLowerCase() };
      });
      const captured = capturedBySession[index];
      const before = await recommend(history, captured, 10, true);
      const after = await recommend(history, captured);
      const expanded = await recommend(history, combinedCatalog);
      const titles = result => result.items.map(item => item.title);
      const rejected = result => result.diagnostics.rejectedReasons.already_rated_book ?? 0;
      if (raw.id === "Y1") {
        assert.ok(titles(before).includes("The Hunger Games /"));
        assert.ok(!titles(after).includes("The Hunger Games /"));
        assert.ok(!titles(expanded).includes("The Hunger Games /"));
        assert.equal(rejected(after), 1);
      } else {
        assert.deepEqual(titles(after), titles(before));
      }
      assert.equal(expanded.items.length, 10);
      if (raw.id === "Y1" || raw.id === "Y3") {
        assert.equal(rejected(expanded), numberedRecord ? 2 : 1);
        if (numberedRecord) assert.ok(!titles(expanded).includes(numberedRecord.title));
      } else {
        assert.equal(rejected(expanded), 0);
      }
      assert.ok(expanded.items.every(item => item.shelvingLocation && item.callNumber));
      summaries.push({
        id: raw.id,
        ratedBooks: toSignals(history).filter(item => item.action !== "skip" && item.bookAuthor !== undefined)
          .map(({ title, action }) => ({ title, action })),
        capturedBefore: titles(before), capturedAfter: titles(after),
        excludedFromCaptured: rejected(after), expanded: titles(expanded), excludedFromExpanded: rejected(expanded),
      });
    }
    let latestY3Replay;
    if (latestY3 && numberedRecord) {
      const history = latestY3.swipes.map(swipe => {
        const card = cardsById.get(swipe.cardId);
        assert.equal(card?.title, swipe.title);
        return { card, direction: swipe.action.toLowerCase() };
      });
      const captured = latestY3.results.recommendations.map((book, index) =>
        catalogRecord(book, book.resultText, "live-Y3-" + (index + 1))
      );
      const before = await recommend(history, captured, 10, true);
      const after = await recommend(history, captured);
      assert.ok(before.items.some(book => book.title === numberedRecord.title));
      assert.ok(!after.items.some(book => book.title === numberedRecord.title));
      assert.equal(after.diagnostics.rejectedReasons.already_rated_book, 1);
      latestY3Replay = {
        originalLiveRank: numberedBook.rank,
        excludedTitle: numberedRecord.title,
        offlineResultTitles: after.items.map(book => book.title),
      };
      console.log("Latest Y3", JSON.stringify(latestY3Replay));
    }
    const report = {
      method: "Ran saved live swipe histories and captured catalog rows through the offline engine. The expanded fixture pools the captured rows and, when supplied, the later numbered catalog variant. These fixtures represent only the captured records.",
      uniqueCapturedRows: combinedCatalog.length,
      sessions: summaries,
      latestY3Replay,
    };
    if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(report, null, 2) + "\n");
    for (const row of summaries) {
      console.log(row.id, JSON.stringify({ before: row.capturedBefore.length, after: row.capturedAfter.length, removed: row.capturedBefore.filter(title => !row.capturedAfter.includes(title)), expanded: row.expanded.length, expandedExcluded: row.excludedFromExpanded }));
    }
  });
}
