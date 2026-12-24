import assert from "node:assert/strict";
import test from "node:test";
import { configRecord, withLibraryIdentitySections } from "../lib/librarySharing/configRecord";
import { buildTasteProfile } from "../screens/recommenders/taste/tasteProfileBuilder";
import { buildTasteProfile as buildV2Profile } from "../app/recommender-v2/tasteProfile";
import { nytSourceAdapter } from "../app/recommender-v2/sources/nytSource";
import type { SourcePlan } from "../app/recommender-v2/types";
import { openLibrarySearchWithTimeout } from "../screens/swipe/swipeHelpers";

test("hosted and stored config identity is preserved without treating invalid sections as records", () => {
  const raw = { library: { id: "school", ageBandDesignation: "teens" }, branding: { libraryName: "School", logoDataUrl: null }, admin: { pinEnabled: true }, extra: [1, 2] };
  assert.deepEqual(withLibraryIdentitySections(raw), raw);
  assert.deepEqual(withLibraryIdentitySections({ library: null, branding: ["invalid"], extra: 1 }), { library: {}, branding: {}, extra: 1 });
  assert.deepEqual(configRecord("not a record"), {});
  assert.deepEqual(configRecord([]), {});
});

test("existing direct swipe traits retain humor and complexity without changing the personality axis count", () => {
  const empty = buildTasteProfile({ tagCounts: {} });
  const withDirect = buildTasteProfile({ tagCounts: {}, directTraits: [{ humor: 0.5, complexity: -0.5 }] });
  assert.equal(empty.axes.humor, 0);
  assert.ok(withDirect.axes.humor > 0);
  assert.ok(withDirect.axes.complexity < 0);
  assert.equal(Object.keys(withDirect.axes).length, 8);
  assert.equal(withDirect.evidence.swipes, empty.evidence.swipes + 1);
  assert.equal(withDirect.evidence.tagSignals, empty.evidence.tagSignals + 1);
  const semantic = buildTasteProfile({ tagCounts: {}, swipedItemTraits: [{ humor: 0.3 }, { toneTraits: ["funny"] }] });
  assert.ok(semantic.axes.humor > 0);
  assert.equal(semantic.evidence.swipes, 2);
});

test("legacy Google Books adapter retains the actual thumbnail URL and subject metadata", async () => {
  const prior = globalThis.fetch;
  try {
    globalThis.fetch = async (input) => {
      assert.equal(new URL(String(input)).hostname, "www.googleapis.com");
      return new Response(JSON.stringify({ items: [{ id: "fixture", volumeInfo: { title: "Fixture Book", authors: ["Fixture Author"], publishedDate: "2020", categories: ["Fiction"], imageLinks: { thumbnail: "http://example.invalid/fixture.jpg" } } }] }), { status: 200 });
    };
    const result = await openLibrarySearchWithTimeout("fixture", 1, 20);
    assert.deepEqual(result.docs, [{ key: "fixture", title: "Fixture Book", author_name: ["Fixture Author"], first_publish_year: 2020, subject: ["Fiction"], cover_i: "https://example.invalid/fixture.jpg" }]);
  } finally {
    globalThis.fetch = prior;
  }
});

test("concurrent NYT overview calls coalesce and populate the existing per-list cache", async () => {
  const original = globalThis.fetch;
  const originalKey = process.env.NYT_BOOKS_API_KEY;
  const originalLists = process.env.V2_NYT_LISTS_OVERRIDE;
  const lists = ["combined-print-and-e-book-fiction", "hardcover-fiction", "trade-fiction-paperback"];
  const plan: SourcePlan = { source: "nyt", enabled: true, status: "planned", intents: [], timeoutMs: 5000 };
  const profile = buildV2Profile({ ageBand: "adult", signals: [] });
  let calls = 0;
  process.env.NYT_BOOKS_API_KEY = "test-fixture-only";
  process.env.V2_NYT_LISTS_OVERRIDE = lists.join(",");
  try {
    globalThis.fetch = async (input) => {
      calls += 1;
      assert.ok(String(input).includes("/overview.json"), "all three requested lists should be served by the single overview request");
      return new Response(JSON.stringify({ results: { lists: lists.map((slug, i) => ({ list_name: slug, list_name_encoded: slug, books: [{ title: "Fixture Title " + i, author: "Fixture Author " + i, primary_isbn13: ["9780143127741", "9780307277671", "9780679783268"][i], description: "A fictional test novel.", rank: 1 }] })) } }), { status: 200 });
    };
    const [a, b] = await Promise.all([nytSourceAdapter.search(plan, { profile }), nytSourceAdapter.search(plan, { profile })]);
    assert.equal(calls, 1);
    assert.equal(a.rawItems.length, 3);
    assert.deepEqual(b.rawItems, a.rawItems);
    const cached = await nytSourceAdapter.search(plan, { profile });
    assert.equal(calls, 1);
    assert.deepEqual(cached.rawItems, a.rawItems);
  } finally {
    globalThis.fetch = original;
    if (originalKey === undefined) delete process.env.NYT_BOOKS_API_KEY; else process.env.NYT_BOOKS_API_KEY = originalKey;
    if (originalLists === undefined) delete process.env.V2_NYT_LISTS_OVERRIDE; else process.env.V2_NYT_LISTS_OVERRIDE = originalLists;
  }
});
