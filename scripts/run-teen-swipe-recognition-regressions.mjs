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
