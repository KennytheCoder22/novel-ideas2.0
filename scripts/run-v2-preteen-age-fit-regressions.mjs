import { deepStrictEqual } from "node:assert";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: {
      esModuleInterop: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });
  module._compile(outputText, filename);
};

const { selectRecommendations } = require("../app/recommender-v2/select.ts");
const { buildTasteProfile } = require("../app/recommender-v2/tasteProfile.ts");

const preteen = buildTasteProfile({
  ageBand: "preteens",
  signals: [{
    id: "dog-man",
    action: "like",
    title: "Dog Man",
    source: "mock",
    format: "graphicNovel",
    genres: ["comedy"],
    themes: ["school", "friendship"],
    weight: 1,
  }],
});

function candidate(title, score, metadata = {}) {
  return {
    id: title,
    source: "openLibrary",
    title,
    creators: ["Author of " + title],
    formats: ["book"],
    genres: ["Juvenile fiction", "Humorous stories"],
    themes: ["friendship"],
    tones: [],
    characterDynamics: [],
    matchedSignals: ["comedy"],
    score,
    scoreBreakdown: { positiveTasteMatch: 3, sourceQualityRelevance: 2.5, ageTeenSuitability: 1 },
    rejectedReasons: [],
    diagnostics: {},
    raw: {},
    ...metadata,
  };
}

const picture = candidate("The Funny Little Woman", 24, {
  raw: { subject: ["Juvenile fiction", "picture book for children"] },
});
const boardBook = candidate("Small Steps", 20, {
  source: "googleBooks",
  raw: { volumeInfo: { categories: ["Juvenile Fiction / Board Books"] } },
});
const illustrated = candidate("Old School", 16, {
  subtitle: "An illustrated middle-grade comedy",
  description: "Greg brings a picture book to his little brother before a class trip.",
});
const graphic = candidate("Dog Man", 15, {
  formats: ["graphicNovel"],
  raw: { subject: ["Picture books", "Graphic novels"] },
});
const catalogGraphic = candidate("The Cardboard Kingdom", 14, {
  raw: { subject_facet: ["Graphic novels", "Picture books", "Middle Grade"] },
});

function ranked(profile, limit, entries) {
  return selectRecommendations(structuredClone(entries), profile, limit)
    .selected.map(({ title }) => title);
}

const older = candidate("An Older School Story", 18, {
  raw: { subject: ["Juvenile fiction", "Reading Level-Grade 9", "Reading Level-Grade 12"] },
});
const books = [picture, boardBook, older, illustrated, graphic, catalogGraphic];
deepStrictEqual(ranked(preteen, 3, books), [illustrated.title, graphic.title, catalogGraphic.title]);
deepStrictEqual(ranked(preteen, 6, books), [illustrated.title, graphic.title, catalogGraphic.title, picture.title, boardBook.title, older.title]);
deepStrictEqual(ranked(preteen, 2, [picture, boardBook]), [picture.title, boardBook.title]);
const kids = buildTasteProfile({
  ageBand: "kids",
  signals: [{ action: "like", title: "Funny animals", genres: ["comedy"], format: "book" }],
});
const kidsPicture = { ...picture,
  genres: ["Picture books", "Juvenile fiction", "Humorous stories"],
  maturityBand: "kids",
  description: "This humorous picture book follows a clever woman and her dumplings.",
};
deepStrictEqual(ranked(kids, 1, [kidsPicture]), [kidsPicture.title]);

console.log("PASS: Pre-Teen selection prefers illustrated comedy and graphic novels, with picture books available for underfill");
