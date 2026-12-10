import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  });
  module._compile(outputText, filename);
};

const { buildTasteProfile } = require("../app/recommender-v2/tasteProfile.ts");
const { normalizeSourceResults } = require("../app/recommender-v2/normalize.ts");
const { scoreCandidates } = require("../app/recommender-v2/score.ts");
const { selectRecommendations } = require("../app/recommender-v2/select.ts");

const sciFi = { title: "Wolf 359", action: "like", genres: ["science fiction"], tags: ["science fiction", "space survival"] };
const dislike = (title) => ({ title, action: "dislike", genres: ["romance"], tags: ["romance", "romantic", "romance"] });
const negative = [dislike("Bridgerton"), dislike("The Notebook"), dislike("Her")];
const positive = { title: "Normal People", action: "like", genres: ["literary romance"], tags: ["romance"] };
const omega = {
  id: "omega", title: "New Texas Mail Order Omega (Science Fiction Mpreg Non-shifter Alpha Omega Romance)",
  authors: ["Tabatha Austin"], formats: ["book"], genres: ["science fiction"], description: "Genre: SciFi MPreg / Alpha Omega Romance.",
};
const thriller = {
  id: "thriller", title: "A Quiet Orbit", authors: ["Alex Smith"], formats: ["book"], genres: ["science fiction"],
  description: "A team aboard an orbital lab investigates sabotage. Two teammates have a brief romance along the way.",
};

function score(records, signals, ageBand = "adult") {
  const profile = buildTasteProfile({ ageBand, signals });
  const candidates = normalizeSourceResults([{ source: "mock", status: "succeeded", rawItems: records, diagnostics: {} }]);
  return { profile, ranked: scoreCandidates(candidates, profile) };
}

const adjustment = (candidate) => candidate.scoreBreakdown.adultRepeatedRomanceDislikePenalty ?? 0;

test("distinct Adult romance Dislikes demote a romance-first candidate before final selection", () => {
  const { profile, ranked } = score([omega, thriller], [sciFi, ...negative]);
  const romance = ranked.find(item => item.id === "omega");
  assert.equal(adjustment(romance), -6);
  assert.equal(adjustment(ranked.find(item => item.id === "thriller")), 0);
  assert.equal(ranked[0].id, "thriller");
  assert.equal(selectRecommendations(ranked, profile, 1).selected[0]?.id, "thriller");
});

test("one title, repeat tags and Skips do not trigger cumulative demotion", () => {
  for (const signals of [
    [sciFi, negative[0]],
    [sciFi, negative[0], negative[0]],
    [sciFi, negative[0], { ...negative[1], action: "skip" }],
  ]) {
    assert.equal(adjustment(score([omega], signals).ranked[0]), 0);
  }
});

test("positive romance evidence and other age bands bypass the extra penalty", () => {
  assert.equal(adjustment(score([omega], [sciFi, positive, ...negative]).ranked[0]), 0);
  assert.equal(adjustment(score([omega], [sciFi, ...negative], "teens").ranked[0]), 0);
});

test("only explicit book metadata triggers the extra penalty, and the deduction is capped", () => {
  const queryOnly = { ...thriller, title: "Saturn Signal", description: "A ship investigates a distress beacon.", queryText: "science fiction romance" };
  const genreOnly = { ...omega, title: "Underglass", description: "A scientist meets a pilot.", genres: ["Fiction / Romance / Science Fiction"] };
  const titleOnly = { ...omega, description: "" };
  const blurbOnly = { ...omega, title: "Distant Planets", description: "Genre: Science fiction romance. A relationship across the stars." };
  const signals = [sciFi, ...Array.from({ length: 12 }, (_, i) => dislike("Romance " + i))];
  for (const record of [genreOnly, titleOnly, blurbOnly]) {
    assert.equal(adjustment(score([record], signals).ranked[0]), -8);
  }
  assert.equal(adjustment(score([queryOnly], signals).ranked[0]), 0);
});
