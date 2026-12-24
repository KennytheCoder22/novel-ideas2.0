import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createInitialGameRecommendationIntegrationState, mergeNativeEvidence } from "./gameRecommendationIntegrationState";
import { canonicalBookIdentity, generateGameRecommendationSlate } from "./gameRecommendationEngine";
import {
  createGameRecommendationSlateFeedbackEvent,
  isGameRecommendationSlateFeedbackEventV1,
} from "./gameRecommendationFeedback";
import { normalizeGameRouteAgeBand } from "./gameRecommendationRouteConfig";
import {
  loadMelaniesGameFromStorage,
  saveMelaniesGameToStorage,
  type MelaniesGameStorage,
} from "./melaniesGameProgressStorage";
import {
  adaptMelanieEvidenceToSignals,
  completeMelanieFinal,
  completeMelanieRanking,
  createInitialMelanieGame,
  restoreMelanieGameState,
  selectMelanieConcepts,
} from "./melaniesGame";

function completeTournament() {
  const initial = createInitialMelanieGame({
    anonymousPlayerId: "player-a",
    libraryId: "library-a",
    ageBand: "teens",
    gameSessionId: "melanie-e2e",
    now: "2026-09-07T00:00:00.000Z",
  });
  const round1 = completeMelanieRanking(selectMelanieConcepts(initial, initial.currentConceptIds.slice(0, 3)));
  const round2 = completeMelanieRanking(selectMelanieConcepts(round1, [
    round1.currentConceptIds[0],
    round1.currentConceptIds[2],
    round1.currentConceptIds[4],
  ]));
  return completeMelanieFinal(selectMelanieConcepts(round2, round2.currentConceptIds.slice(0, 3)));
}

const candidates = Array.from({ length: 10 }, (_, index) => ({
  id: `candidate-${index}`,
  source: index % 2 ? "googleBooks" : "openLibrary",
  sourceId: `source-${index}`,
  title: `Real Production Book ${index}`,
  creators: [`Author ${index}`],
  coverUrl: `https://example.test/cover-${index}.jpg`,
  description: `Production description ${index}.`,
  format: "book" as const,
  matchedSignals: [`signal-${index}`, "atmospheric"],
  raw: {},
}));

test("real-story screen hides identities until reveal and saves session-scoped preferences", () => {
  const source = fs.readFileSync(path.join(process.cwd(), "features/recommendation-games/melanie/RealStoryTournament.tsx"), "utf8");
  assert(source.includes("sessionScopedEvidence: true"));
  assert(source.includes("submitFinalRecommendationFeedback"));
  assert(source.includes("blurRadius={hidden ? 8 : 0}"), "real covers remain obscured until reveal");
  assert(source.includes("<Cover book={books.get(id)!} hidden thumbnail />"), "saved hand uses the same anonymous cover component");
  assert(source.includes('importantForAccessibility={hidden ? "no-hide-descendants"'));
  assert(source.includes("recordBookTournament"));
  assert(source.includes("melanieArtworkPhase"));
  for (const example of ["The Ninja's Daughter", "Burn-In", "The Butterfly Collector", "The Jeweller"]) {
    assert(!source.includes(example), `approved artwork example content must not be hard-coded: ${example}`);
  }
  assert(!source.includes("createMelanieCoverArt"));
});

test("authorized visual crops are local, optimized, and do not ship whole-screen references", () => {
  const assetDirectory = path.join(process.cwd(), "assets", "games", "melanies-game");
  const assets = fs.readdirSync(assetDirectory).sort();
  assert.deepEqual(assets, [
    "challenger-left.webp",
    "challenger-right.webp",
    "entry-left.webp",
    "entry-right.webp",
    "library-left.webp",
    "library-right.webp",
    "library-scene.webp",
    "opening-left.webp",
    "opening-right.webp",
    "portal-library-left.webp",
    "portal-library-right.webp",
    "portal-melanie.webp",
    "ranking-left.webp",
    "ranking-right.webp",
    "reveal-left.webp",
    "reveal-right.webp",
  ]);
  assert(assets.every((asset) => fs.statSync(path.join(assetDirectory, asset)).size < (asset === "library-scene.webp" ? 300_000 : 80_000)));
});

test("canonical book identities preserve non-Latin titles and authors", () => {
  const first = canonicalBookIdentity({
    id: "jp-1", source: "googleBooks", title: "東京物語", creators: ["山田太郎"],
  });
  const second = canonicalBookIdentity({
    id: "jp-2", source: "googleBooks", title: "海辺の城", creators: ["佐藤花子"],
  });
  assert.notEqual(first, second);
  assert.notEqual(first, ":unknown-author");
});

test("all four route vocabularies map to age-specific Melanie pools", () => {
  assert.equal(normalizeGameRouteAgeBand("kids"), "kids");
  assert.equal(normalizeGameRouteAgeBand("preteens"), "preteens");
  assert.equal(normalizeGameRouteAgeBand("teens"), "teens");
  assert.equal(normalizeGameRouteAgeBand("adults"), "adult");
});

test("reload restore is exact-context only and rejects legacy or cross-context state", () => {
  const completed = completeTournament();
  const raw = JSON.stringify(completed);
  assert.deepEqual(restoreMelanieGameState(raw, {
    anonymousPlayerId: "player-a",
    libraryId: "library-a",
    ageBand: "teens",
  }), completed);
  assert.equal(restoreMelanieGameState(raw, {
    anonymousPlayerId: "player-b",
    libraryId: "library-a",
    ageBand: "teens",
  }), null);
  assert.equal(restoreMelanieGameState(raw, {
    anonymousPlayerId: "player-a",
    libraryId: "library-b",
    ageBand: "teens",
  }), null);
  assert.equal(restoreMelanieGameState(raw, {
    anonymousPlayerId: "player-a",
    libraryId: "library-a",
    ageBand: "adult",
  }), null);
  assert.equal(restoreMelanieGameState(JSON.stringify({ ...completed, schemaVersion: "legacy" }), {
    anonymousPlayerId: "player-a",
    libraryId: "library-a",
    ageBand: "teens",
  }), null);
  assert.equal(restoreMelanieGameState(JSON.stringify({
    ...completed,
    recommendations: [{}],
    finalRecommendationRanking: [""],
  }), {
    anonymousPlayerId: "player-a",
    libraryId: "library-a",
    ageBand: "teens",
  }), null);
});

test("fresh tabs restore the latest durable context without stale cross-tab overwrite", async () => {
  const values = new Map<string, string>();
  const storage: MelaniesGameStorage = {
    async getItem(key) {
      return values.get(key) || null;
    },
    async setItem(key, value) {
      values.set(key, value);
    },
  };
  const older = createInitialMelanieGame({
    anonymousPlayerId: "persistent-player",
    libraryId: "persistent-library",
    ageBand: "adult",
    gameSessionId: "older-session",
    now: "2026-09-07T10:00:00.000Z",
  });
  const newer = createInitialMelanieGame({
    anonymousPlayerId: "persistent-player",
    libraryId: "persistent-library",
    ageBand: "adult",
    gameSessionId: "newer-session",
    now: "2026-09-07T11:00:00.000Z",
  });

  await saveMelaniesGameToStorage(storage, older, "tab-one");
  await saveMelaniesGameToStorage(storage, newer, "tab-two");
  await saveMelaniesGameToStorage(
    storage,
    { ...older, updatedAt: "2026-09-07T12:00:00.000Z" },
    "tab-one",
  );

  assert.equal(
    (await loadMelaniesGameFromStorage(
      storage,
      "persistent-player",
      "persistent-library",
      "adult",
      "fresh-tab",
    ))?.gameSessionId,
    "newer-session",
  );
  assert.equal(
    (await loadMelaniesGameFromStorage(
      storage,
      "persistent-player",
      "persistent-library",
      "adult",
      "tab-one",
    ))?.gameSessionId,
    "newer-session",
  );
  assert.equal(
    await loadMelaniesGameFromStorage(
      storage,
      "different-player",
      "persistent-library",
      "adult",
      "fresh-tab",
    ),
    null,
  );
});

test("full tournament feeds production recommender constraints and returns three positioned real books", async () => {
  const completed = completeTournament();
  const signals = adaptMelanieEvidenceToSignals(completed.evidence);
  const integration = mergeNativeEvidence(
    createInitialGameRecommendationIntegrationState({
      game: "melanies_game",
      anonymousPlayerId: completed.anonymousPlayerId,
      gameSessionId: completed.gameSessionId,
    }),
    `${completed.gameSessionId}:final-tournament`,
    signals,
  );
  let received: Record<string, unknown> | null = null;
  const outcome = await generateGameRecommendationSlate({
    state: { ...integration, shownBookIdentityIds: ["real-production-book-0:author-0"] },
    ageBand: "teens",
    enabledSources: { googleBooks: false, openLibrary: false, localLibrary: true },
    library: { libraryId: "yvhs", localCollectionOnly: true },
    localLibraryCurationTrusted: true, // legacy callers must not confer exemption
    runRecommender: async (session) => {
      received = session;
      return { items: candidates.map(candidate => ({ ...candidate, source: "localLibrary" })) };
    },
    now: () => "2026-09-07T00:05:00.000Z",
  });
  assert.equal(outcome.status, "shown");
  if (outcome.status !== "shown") return;
  assert.deepEqual(outcome.items.map((item) => item.position), ["strongest", "strong", "adventurous"]);
  assert.equal(outcome.items.length, 3);
  assert(!outcome.items.some((item) => item.book.id === "real-production-book-0:author-0"));
  assert.equal((received as any).ageBand, "teens");
  assert.equal((received as any).enabledSources.localLibrary, true);
  assert.equal((received as any).libraryId, "yvhs");
  assert.equal((received as any).localLibraryCurationTrusted, undefined);
  assert.equal((received as any).signals.length, signals.length);
  assert(outcome.state.shownBookIdentityIds.length >= 4);
});

test("production recommendation failure is retryable and does not mutate shown history", async () => {
  const state = createInitialGameRecommendationIntegrationState({
    game: "melanies_game",
    anonymousPlayerId: "player-a",
    gameSessionId: "melanie-e2e",
  });
  const outcome = await generateGameRecommendationSlate({
    state,
    ageBand: "adult",
    enabledSources: { googleBooks: true },
    runRecommender: async () => {
      throw new Error("offline");
    },
  });
  assert.equal(outcome.status, "error");
  assert.deepEqual(outcome.state, state);
});

test("final slate admits only explicit book formats", async () => {
  const state = createInitialGameRecommendationIntegrationState({
    game: "melanies_game",
    anonymousPlayerId: "player-a",
    gameSessionId: "melanie-books-only",
  });
  const outcome = await generateGameRecommendationSlate({
    state,
    ageBand: "teens",
    enabledSources: { googleBooks: true, kitsu: true, comicVine: true },
    runRecommender: async () => ({
      items: [
        { ...candidates[0], id: "comic", format: "comic", formats: ["comic"] },
        { ...candidates[1], id: "manga", format: "manga", formats: ["manga"] },
        ...candidates.slice(2, 6).map((candidate) => ({ ...candidate, formats: ["book"] as const })),
      ],
    }),
  });
  assert.equal(outcome.status, "shown");
  if (outcome.status !== "shown") return;
  assert(!outcome.items.some((item) => item.book.sourceId === "source-0" || item.book.sourceId === "source-1"));
});

test("optional final ranking uses the dedicated durable recommendation feedback contract", () => {
  const event = createGameRecommendationSlateFeedbackEvent({
    game: "melanies_game",
    anonymousPlayerId: "player-a",
    gameSessionId: "melanie-e2e",
    evidenceSnapshotVersion: "v1",
    evidenceSnapshot: {
      signalCount: 18,
      positiveSignalCount: 9,
      negativeSignalCount: 9,
      sources: ["melanies_game"],
      semanticTags: ["mystery"],
    },
    evidenceMode: "semantic_only",
    recommendations: candidates.slice(0, 3).map((candidate, index) => ({
      id: `real-production-book-${index}:author-${index}`,
      source: candidate.source,
      sourceId: candidate.sourceId,
      title: candidate.title,
      author: candidate.creators[0],
      rank: index + 1,
    })),
    ranking: [
      "real-production-book-1:author-1",
      "real-production-book-0:author-0",
      "real-production-book-2:author-2",
    ],
    preferredBookId: "real-production-book-1:author-1",
    ageBand: "teens",
    library: { libraryId: "library-a", localCollectionOnly: false },
    shownAt: "2026-09-07T00:05:00.000Z",
    respondedAt: "2026-09-07T00:06:00.000Z",
  });
  assert(isGameRecommendationSlateFeedbackEventV1(event));
  assert.equal(event.schemaVersion, "game_recommendation_slate_feedback_v1");
});
