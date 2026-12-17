import { createRequire } from "node:module";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const require = createRequire(import.meta.url);
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
  const source = readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      moduleResolution: ts.ModuleResolutionKind.Node10,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;
  module._compile(output, filename);
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { normalizeSourceResults } = require(resolve(root, "app", "recommender-v2", "normalize.ts"));
const { importLocalCollectionCsv } = require(resolve(root, "lib", "localCollection", "index.ts"));
const { buildRecommendationArtifact } = require(resolve(root, "lib", "localCollection", "storage.ts"));
const {
  DESCRIPTION_FALLBACK,
  cleanRecommendationDescription,
  recommendationDescriptionExcerpt,
} = require(resolve(root, "screens", "swipe", "recommendationDescription.ts"));
const { recommendationReason } = require(resolve(root, "screens", "swipe", "recommendationReason.ts"));
const { encodeGzipBase64Json } = require(resolve(root, "lib", "librarySharing", "client.ts"));

const swipeSource = readFileSync(resolve(root, "screens", "SwipeDeckScreen.tsx"), "utf8");
const sourceFiles = {
  googleBooks: readFileSync(resolve(root, "app", "recommender-v2", "sources", "googleBooksSource.ts"), "utf8"),
  openLibrary: readFileSync(resolve(root, "app", "recommender-v2", "sources", "openLibrarySource.ts"), "utf8"),
  kitsu: readFileSync(resolve(root, "app", "recommender-v2", "sources", "kitsuSource.ts"), "utf8"),
  comicVine: readFileSync(resolve(root, "app", "recommender-v2", "sources", "comicVineSource.ts"), "utf8"),
  nyt: readFileSync(resolve(root, "app", "recommender-v2", "sources", "nytSource.ts"), "utf8"),
  localLibrary: readFileSync(resolve(root, "app", "recommender-v2", "sources", "localLibrarySource.ts"), "utf8"),
};
const localCollectionStorageSource = readFileSync(resolve(root, "lib", "localCollection", "storage.ts"), "utf8");
const localCollectionPresentationSource = readFileSync(resolve(root, "lib", "localCollection", "presentation.ts"), "utf8");
const librarySharingClientSource = readFileSync(resolve(root, "lib", "librarySharing", "client.ts"), "utf8");
const localCollectionApiSource = readFileSync(resolve(root, "api", "local-collection.ts"), "utf8");
const adminSource = readFileSync(resolve(root, "app", "app_admin-web.tsx"), "utf8");

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
    passed += 1;
  } catch (error) {
    console.error(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`);
    failed += 1;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

check("normalized candidate preserves a common description field", () => {
  const [candidate] = normalizeSourceResults([{
    source: "googleBooks",
    status: "succeeded",
    rawItems: [{
      id: "gb:1",
      title: "Known Book",
      authors: ["Known Author"],
      description: "<p>A factual publisher description.</p>",
      formats: ["book"],
    }],
    diagnostics: { source: "googleBooks", status: "succeeded", planned: true, attempted: true, timedOut: false, rawCount: 1, queries: [] },
  }]);
  assert(candidate?.description === "<p>A factual publisher description.</p>", "description was not preserved");
  assert(candidate?.displayDescription === candidate?.description, "common display description was not normalized");
});

check("presentation cleaning removes markup and decodes entities", () => {
  const cleaned = cleanRecommendationDescription("<p>A story &amp; a mystery.</p><script>bad()</script>");
  assert(cleaned === "A story & a mystery.", `unexpected cleaned description: ${cleaned}`);
});

check("presentation excerpt is bounded to five sentences", () => {
  const excerpt = recommendationDescriptionExcerpt("One. Two. Three. Four. Five. Six.");
  assert(excerpt === "One. Two. Three. Four. Five.", `unexpected excerpt: ${excerpt}`);
});

check("missing descriptions use the explicit fallback", () => {
  assert(recommendationDescriptionExcerpt("") === DESCRIPTION_FALLBACK, "missing-description fallback changed");
});

check("Local Collection items without descriptions remain explicitly empty", () => {
  const [candidate] = normalizeSourceResults([{
    source: "localLibrary",
    status: "succeeded",
    rawItems: [{
      id: "local:without-description",
      title: "Local Book Without Summary",
      authors: ["Known Local Author"],
      formats: ["book"],
    }],
    diagnostics: { source: "localLibrary", status: "succeeded", planned: true, attempted: true, timedOut: false, rawCount: 1, queries: [] },
  }]);
  assert(candidate?.description === undefined, "missing local description entered scoring metadata");
  assert(candidate?.displayDescription === undefined, "missing local description was fabricated");
  assert(recommendationDescriptionExcerpt(candidate?.displayDescription) === DESCRIPTION_FALLBACK, "missing local description did not use the graceful fallback");
});

check("CSV summary aliases persist into recommendation records", () => {
  const artifact = importLocalCollectionCsv({
    csvText: [
      "Title,Author,ISBN,Summary",
      "Known Local Book,Known Local Author,9780306406157,A catalog-provided summary.",
    ].join("\n"),
    sourceFilename: "descriptions.csv",
    importTimestamp: "2026-08-27T00:00:00.000Z",
  });

  check("Local Collection descriptions remain presentation-only", () => {
    const [candidate] = normalizeSourceResults([{
      source: "localLibrary",
      status: "succeeded",
      rawItems: [{
        id: "local:1",
        title: "Known Local Book",
        authors: ["Known Local Author"],
        description: "A librarian-provided annotation.",
        formats: ["book"],
      }],
      diagnostics: { source: "localLibrary", status: "succeeded", planned: true, attempted: true, timedOut: false, rawCount: 1, queries: [] },
    }]);
    assert(candidate?.description === undefined, "Local Collection description entered scoring metadata");
    assert(candidate?.displayDescription === "A librarian-provided annotation.", "Local Collection display description was lost");
  });
  const recommendationArtifact = buildRecommendationArtifact(artifact);
  assert(
    recommendationArtifact.records[0]?.description === "A catalog-provided summary.",
    "CSV summary did not survive normalization and recommendation storage",
  );
});

check("why text uses the same actual swipes as the recommendation run", () => {
  assert(swipeSource.includes("normalizeRecommenderV2Items(result, v2Signals, ageBand)"), "presentation did not receive the engine's swipes");
  assert(swipeSource.includes("recommendationReason(candidate, swipes, ageBand)"), "card reasons were not generated from the swipes");
});

check("YVHS reason connects a specific Like to a detail in the catalog description", () => {
  const [candidate] = normalizeSourceResults([{
    source: "localLibrary",
    status: "succeeded",
    rawItems: [{
      id: "local:black-white",
      title: "Black and White",
      description: "Two star high school basketball players, one black and one white, experience the justice system differently after committing a crime together and getting caught.",
      genres: ["Sports"],
      facets: ["fantasy"],
    }],
    diagnostics: { source: "localLibrary" },
  }]);
  assert(candidate.description === undefined, "test must use the display-only local catalog description");
  const reason = recommendationReason(candidate, [
    { title: "The Hate U Give", action: "like", tags: ["systemic injustice"] },
    { title: "Ted Lasso", action: "like", genres: ["Sports / Comedy"] },
    { title: "A Disliked Card", action: "dislike", genres: ["Crime"] },
  ]);
  assert(reason.includes("The Hate U Give") && reason.includes("justice system differently"), "missing the liked title or the book's evidence");
  assert(!/A Disliked Card|fantasy/.test(reason), "unrelated evidence entered the reason");
});

check("shared named characters outrank a generic mystery connection", () => {
  const reason = recommendationReason({
    source: "localLibrary",
    title: "Library of Souls",
    displayDescription: "Time is running out for the Peculiar Children. They must rescue their beloved Miss Peregrine.",
    raw: {},
  }, [
    { title: "Sherlock", action: "like", genres: ["Mystery"] },
    { title: "Miss Peregrine's Home for Peculiar Children", action: "like", genres: ["Fantasy"] },
  ]);
  assert(reason.includes("Miss Peregrine's Home for Peculiar Children") && reason.includes("features Miss Peregrine and the Peculiar Children"), "the concrete story link is missing");
  assert(!reason.includes("Sherlock"), "the generic mystery card displaced the shared story link");
  const uncorroborated = recommendationReason({
    source: "localLibrary", title: "Her New School", displayDescription: "The new student meets Miss Peregrine.", raw: {},
  }, [{ title: "Miss Peregrine's Home for Peculiar Children", action: "like", genres: ["Fantasy"] }]);
  assert(!uncorroborated.includes("You liked"), "a shared name alone should not imply a series connection");
});

check("reasons ignore search snippets, reference records, and negated or promotional features", () => {
  const likes = [{ title: "The Wild Robot", action: "like", genres: ["Survival"] }];
  const narrative = "A young robot must survive alone in the forest.";
  const cases = [
    { source: "googleBooks", title: "Unrelated Volume", description: narrative, raw: { volumeInfo: {} } },
    { source: "googleBooks", title: "Critical Studies", raw: { volumeInfo: { description: "A seminar paper on a character who must survive alone." } } },
    { source: "openLibrary", title: "A History", description: "No fight for survival appears in this story.", raw: {} },
    { source: "openLibrary", title: "Book Club Selection", description: "For fans of stories where a robot must survive.", raw: {} },
    { source: "localLibrary", title: "Untitled", description: "", raw: { queryText: narrative, facets: ["survival"] } },
  ];
  for (const item of cases) {
    assert(!recommendationReason(item, likes).includes("The Wild Robot"), "unsupported story claim for " + item.title);
  }
  const item = { source: "googleBooks", title: "Forest Robot", raw: { volumeInfo: { description: narrative } } };
  assert(recommendationReason(item, likes).includes("must survive alone"), "actual volume description should support a reason");
  for (const action of ["skip", "dislike"]) {
    assert(!recommendationReason(item, [{ ...likes[0], action }]).includes("The Wild Robot"), action + " supplied a positive reason");
  }
});


check("explicit Runaways crossover outranks a generic feature and names the actual team", () => {
  const description = "When an alien invades Los Angeles, Karolina Dean must stop him. The Runaways embark on a coast-to-coast adventure with Cloak and Dagger and the New Avengers. A childhood friendship is tested.";
  const likes = [
    { title: "One Piece", action: "like", tags: ["friendship"] },
    { title: "Avengers: Endgame", action: "like", tags: ["superheroes"] },
  ];
  for (const candidate of [
    { source: "openLibrary", title: "Runaways", description, raw: {} },
    { source: "googleBooks", title: "Runaways", raw: { volumeInfo: { description } } },
  ]) {
    const reason = recommendationReason(candidate, likes);
    assert(reason.startsWith("You liked “Avengers: Endgame.”"), "specific crossover should outrank friendship");
    assert(reason.includes("adventure with Cloak and Dagger and the New Avengers"), "the actual crossover sentence should appear");
  }
});

check("YVHS can use explicit series world and prequel evidence from catalog details", () => {
  const like = { title: "The Maze Runner", action: "like", tags: ["survival"] };
  const local = {
    source: "localLibrary", title: "The Maze Cutter",
    displayDescription: "73 years after THE MAZE RUNNER series, the descendants of dystopia have thrived on the island.",
    raw: {},
  };
  const reason = recommendationReason(local, [like]);
  assert(reason.includes("You liked “The Maze Runner.”") && reason.includes("after THE MAZE RUNNER series"), "catalog series evidence was missed");
  const prequel = { ...local, title: "The Kill Order", displayDescription: "A prequel to The Maze Runner, set before the maze was built." };
  assert(recommendationReason(prequel, [like]).includes("A prequel to The Maze Runner"), "catalog prequel evidence was missed");
  for (const action of ["skip", "dislike"]) {
    assert(!recommendationReason(local, [{ ...like, action }]).includes("You liked"), action + " supplied a series reason");
  }
});

check("named references require an actual relationship and positive swipe evidence", () => {
  const cases = [
    { title: "Runaways", description: "Perfect for fans of the New Avengers, this mystery follows young heroes." },
    { title: "Runaways", description: "The publisher also puts out New Avengers comics." },
    { title: "Runaways", description: "The Runaways never team up with the New Avengers." },
    { title: "Runaways", description: "The Runaways team up with Cloak instead of the New Avengers." },
  ];
  const like = { title: "Avengers: Endgame", action: "like", tags: ["superheroes"] };
  for (const candidate of cases) {
    const reason = recommendationReason({ ...candidate, source: "openLibrary", raw: {} }, [like]);
    assert(!reason.includes("You liked"), "unsupported crossover: " + candidate.description);
  }
  const description = "The Runaways go on an adventure alongside the New Avengers.";
  for (const action of ["skip", "dislike"]) {
    assert(!recommendationReason({ title: "Runaways", source: "openLibrary", raw: {}, description }, [{ ...like, action }]).includes("You liked"), action + " supplied a crossover reason");
  }
  assert(!recommendationReason({
    title: "Runaways", source: "googleBooks", description, raw: { volumeInfo: {} },
  }, [like]).includes("You liked"), "a search excerpt supplied the crossover");
  assert(!recommendationReason({
    title: "The Maze Cutter", source: "localLibrary",
    displayDescription: "Perfect for readers of The Maze Runner series.", raw: {},
  }, [{ title: "The Maze Runner", action: "like" }]).includes("You liked"), "a comparison supplied the series link");
});

check("verified catalog names, creators and volumes explain same-series books without a synopsis", () => {
  const scythe = { title: "Scythe", bookAuthor: "Neal Shusterman", action: "like" };
  const gleanings = {
    source: "localLibrary", title: "Gleanings : stories from Arc of a Scythe /", creators: ["Shusterman, Neal, 1962-"],
    displayDescription: "A collection of short stories.", raw: {},
  };
  const reason = recommendationReason(gleanings, [scythe]);
  assert(reason.includes("You liked “Scythe.”") && reason.includes("collects stories") && reason.includes("Arc of a Scythe"), "missing verified collection connection");
  const lying = { title: "One of Us Is Lying", bookAuthor: "Karen M. McManus", action: "like" };
  const back = { source: "localLibrary", title: "One of us is back / BOOK 3", creators: ["McManus, Karen M.,"], raw: {} };
  const backReason = recommendationReason(back, [lying]);
  assert(backReason.includes("You liked “One of Us Is Lying.”") && backReason.includes("book 3"), "missing verified third book");
});

check("series metadata cannot override a wrong creator, wrong volume, or ineligible swipe", () => {
  const like = { title: "One of Us Is Lying", bookAuthor: "Karen M. McManus", action: "like" };
  const candidate = { source: "localLibrary", title: "One of us is back / BOOK 3", creators: ["McManus, Karen M."], raw: {} };
  for (const book of [
    { ...candidate, creators: [] },
    { ...candidate, creators: ["Different Author"] },
    { ...candidate, title: "One of us is back / BOOK 2" },
    { ...candidate, title: "One of Us Is Lying / BOOK 1" },
    { ...candidate, displayDescription: "A study guide to the original novel." },
  ]) {
    assert(!recommendationReason(book, [like]).includes("You liked"), "unverified series reason for " + book.title);
  }
  for (const swipe of [{ ...like, action: "dislike" }, { ...like, action: "skip" }, { ...like, bookAuthor: undefined }]) {
    assert(!recommendationReason(candidate, [swipe]).includes("You liked"), "a series reason used an ineligible swipe");
  }
});

check("space-travel explanations require specific positive evidence on both sides", () => {
  const candidate = { source: "openLibrary", title: "The Star Challengers Trilogy",
    description: "They venture to a moon base, a space station, and an asteroid!", raw: {} };
  const jurassic = { title: "Jurassic Park", action: "like", genres: ["Adventure / Sci-Fi"],
    tags: ["science fiction", "dinosaurs"], storyEvidence: ["dinosaurs", "science_problem_solving", "survival"] };
  const martian = { title: "The Martian", action: "like", genres: ["Science Fiction"],
    storyEvidence: ["space_survival", "science_problem_solving"] };
  assert(!recommendationReason(candidate, [jurassic]).includes("space travel"), "a broad sci-fi tag invented a space feature");
  const reason = recommendationReason(candidate, [jurassic, martian]);
  assert(reason.includes("You liked “The Martian.”") && reason.includes("space station"), "specific space evidence did not win");
  assert(!recommendationReason(candidate, [jurassic, { ...martian, action: "dislike" }]).includes("space travel"), "a Dislike supplied space evidence");
  assert(!recommendationReason({ ...candidate, description: "Children make toy robots in class." }, [martian]).includes("space travel"), "book evidence was missing");
});


check("verified Maze Runner prequels use the book Like even when the synopsis omits the series", () => {
  const likedBook = { title: "The Maze Runner", bookAuthor: "James Dashner", action: "like" };
  const hungerGames = { title: "The Hunger Games", action: "like", tags: ["survival"] };
  const prequel = {
    title: "The kill order /", source: "localLibrary", creators: ["Dashner, James,"],
    displayDescription: "Mark and Trina struggle to survive as modern civilization is destroyed by sun flares and mutating diseases.", raw: {},
  };
  const reason = recommendationReason(prequel, [hungerGames, likedBook]);
  assert(reason.includes("You liked “The Maze Runner.”") && reason.includes("a prequel in the Maze Runner series"), "the verified prequel should take precedence over survival");
  for (const book of [
    { ...prequel, creators: ["Other Author"] },
    { ...prequel, title: "The Kill Order / BOOK 2 /" },
    { ...prequel, displayDescription: "A study guide to The Kill Order." },
  ]) assert(!recommendationReason(book, [likedBook]).includes("You liked"), "unverified prequel identification");
  for (const swipe of [
    { ...likedBook, bookAuthor: undefined },
    { ...likedBook, action: "dislike" },
    { ...likedBook, action: "skip" },
  ]) assert(!recommendationReason(prequel, [swipe]).includes("You liked"), "ineligible prequel Like");
  const other = { ...prequel, title: "The Fever Code / BOOK 5 /", displayDescription: undefined };
  assert(recommendationReason(other, [likedBook]).includes("a prequel in the Maze Runner series"), "the other verified prequel should use the same metadata path");
});

check("creative building Likes match documented inventions and physical builds", () => {
  const creative = { title: "Creative Galaxy", action: "like", genres: ["Creativity / Art / Expression"], themes: ["building", "art"] };
  const toyStory = { title: "Toy Story", action: "like", tags: ["friendship"] };
  const candidate = { title: "An Inventor's Mess", source: "googleBooks", raw: { volumeInfo: {
    description: "Trixie and her best friend build a robot. Some of their inventions go haywire.",
  } } };
  const reason = recommendationReason(candidate, [toyStory, creative]);
  assert(reason.includes("You liked “Creative Galaxy.”") && reason.includes("build a robot"), "specific building evidence should outrank friendship");
  assert(recommendationReason({
    ...candidate, raw: { volumeInfo: { description: "At camp, Trixie can invent whatever she likes." } },
  }, [creative]).includes("invent whatever"), "explicit invention in a trusted synopsis should support the reason");
  for (const description of [
    "They are building a friendship at camp.",
    "They build a house of cards in their imagination.",
    "Trixie never builds a robot.",
    "The market has a display of inventions.",
    "Perfect for fans of stories about children building machines.",
  ]) {
    assert(!recommendationReason({
      ...candidate, raw: { volumeInfo: { description } },
    }, [creative]).includes("You liked"), "unsupported invention explanation for " + description);
  }
  assert(!recommendationReason(candidate, [{ ...creative, themes: ["world building"] }]).includes("You liked"), "world building is not a making-things signal");
  assert(!recommendationReason({ ...candidate, description: candidate.raw.volumeInfo.description, raw: { volumeInfo: {} } }, [creative]).includes("You liked"),
    "a search snippet cannot supply invention evidence");
  for (const action of ["skip", "dislike"]) {
    assert(!recommendationReason(candidate, [{ ...creative, action }]).includes("You liked"), action + " supplied invention evidence");
  }
});


check("K–2 space Likes explain verified catalog subjects when the synopsis is sparse", () => {
  const wallE = { title: "WALL·E", action: "like", genres: ["Science Fiction"], themes: ["space", "robots"] };
  const candidate = {
    title: "Astronauts", source: "openLibrary", displayDescription: '"--Cataloguer.',
    raw: { rawOpenLibraryDoc: { subject: ["Juvenile fiction", "Astronauts", "Readers (Primary)"] } },
  };
  assert(recommendationReason(candidate, [wallE], "kids") ===
    "You liked “WALL·E.” This book’s catalog lists “Astronauts” as a subject.", "actual catalog subject should support the K–2 reason");
  assert(recommendationReason({
    title: "Up and Away", source: "googleBooks",
    raw: { volumeInfo: { categories: ["Juvenile Nonfiction / Science & Nature / Space Exploration"] } },
  }, [wallE], "kids").includes("lists “Space Exploration”"), "a verified category should support another space book");
  assert(!recommendationReason(candidate, [wallE], "teens").includes("You liked"), "catalog fallback should be scoped to Kids");
  assert(!recommendationReason(candidate, [{ ...wallE, action: "skip" }, { ...wallE, action: "dislike" }], "kids").includes("You liked"),
    "Skip or Dislike must never become positive evidence");
  assert(!recommendationReason(candidate, [{ ...wallE, title: "Jurassic Park", themes: ["dinosaurs"] }], "kids").includes("You liked"),
    "generic sci-fi must not supply a space Like");
  for (const raw of [
    { queryText: "astronauts", themes: ["space"], subject: ["Astronauts"] },
    { rawOpenLibraryDoc: { subject: ["Science fiction", "Personal space", "Office space"] } },
  ]) {
    assert(!recommendationReason({ ...candidate, raw }, [wallE], "kids").includes("You liked"),
      "title, query text, derived labels, and unrelated uses of space must not supply catalog evidence");
  }
});

check("K–2 space Likes use documented story action when the catalog category is generic", () => {
  const spaceLike = { title: "WALL·E", action: "like", genres: ["Science Fiction"], themes: ["space", "robots"] };
  const description = "The author was an astronaut. A little mouse dreams of traveling to outer space.";
  const candidate = { title: "A Tiny Space Adventure", source: "googleBooks",
    raw: { volumeInfo: { description, categories: ["Juvenile Fiction"] } } };
  const reason = recommendationReason(candidate, [spaceLike], "kids");
  assert(reason === "You liked “WALL·E.” The description says, “A little mouse dreams of traveling to outer space.”",
    "quote the story’s travel rather than the author’s background");
  assert(recommendationReason({
    title: "The Star Crew", source: "openLibrary",
    raw: { rawOpenLibraryDoc: { description: { value: "The crew launches into orbit." } } },
  }, [spaceLike], "kids").includes("The crew launches into orbit"), "original Open Library synopsis should support a match");
  assert(!recommendationReason(candidate, [spaceLike], "teens").includes("You liked"), "the new fallback should be scoped to Kids");
  for (const synopsis of [
    "A book by a retired astronaut and space shuttle commander.",
    "Perfect for fans of stories about mice who travel to outer space.",
    "A follow-up to The Fly Who Flew to Space, this book follows a fly on an undersea adventure.",
    "The children never travel to outer space.",
    "They travel through an open workspace.",
  ]) {
    assert(!recommendationReason({ ...candidate, raw: { volumeInfo: { description: synopsis } } }, [spaceLike], "kids").includes("You liked"),
      "unsupported space explanation for " + synopsis);
  }
  for (const source of ["googleBooks", "openLibrary"]) {
    assert(!recommendationReason({ ...candidate, source, description, raw: { queryText: "travel to outer space" } }, [spaceLike], "kids").includes("You liked"),
      "only the provider's catalog synopsis can supply new space evidence");
  }
  for (const swipe of [
    { ...spaceLike, action: "skip" }, { ...spaceLike, action: "dislike" },
    { ...spaceLike, title: "Jurassic Park", themes: ["dinosaurs"] },
  ]) {
    assert(!recommendationReason(candidate, [swipe], "kids").includes("You liked"), "a space reason requires a specific space Like");
  }
});

check("a verified space mission outranks incidental animal and author references in either Like order", () => {
  const book = { title: "A Little Explorer", source: "googleBooks", raw: { volumeInfo: {
    description: "Astronaut Jane Smith flew with mice. A mouse wants to travel to outer space.",
  } } };
  const animals = { action: "like", title: "Animal Club", genres: ["Animals"] };
  const space = { action: "like", title: "Orbital Crew", tags: ["space"] };
  for (const likes of [[animals, space], [space, animals]]) {
    const reason = recommendationReason(book, likes, "kids");
    assert(reason.includes("Orbital Crew") && reason.includes("A mouse wants") && !reason.includes("Jane Smith"), reason);
  }
});

check("a matching story detail beats a broad genre and never borrows a Dislike", () => {
  const book = { title: "The Search", source: "localLibrary", displayDescription:
    '"A student begins an investigation into missing paintings"--Provided by publisher.' };
  const broad = { action: "like", title: "A Puzzle", genres: ["Mystery"] };
  const focused = { action: "like", title: "Tracing Steps", genres: ["Mystery"], storyEvidence: ["investigation"] };
  for (const likes of [[broad, focused], [focused, broad]]) {
    assert(recommendationReason(book, likes).includes("Tracing Steps"), "lost the direct anchor");
  }
  for (const action of ["dislike", "skip"]) {
    assert(recommendationReason(book, [broad, { ...focused, action }]).includes("A Puzzle"), "ineligible anchor");
  }
});

check("sales keywords cannot supply book evidence, including unlabelled lists or series claims", () => {
  const likes = [{ title: "Winter Moon", genres: ["Fantasy"], action: "like" }];
  for (const description of [
    "A child goes home. Keywords: A.B. Writer, YA, magic, fantasy, romance",
    "They leave town. academy romance, young adult magic fantasy, teen paranormal romance ebooks, fantasy, angels, demons, magic",
    "YA, magic, fantasy", "Tags: A sequel to Winter Moon.", "Series awards: Magic Castle was shortlisted.",
    "What readers are saying: This book is magical!", "Fans of Magic Castle will love it.",
    "The author was a wizard at telling stories.", "She doesn't have magic.",
  ]) {
    const reason = recommendationReason({ title: "A Long Journey", source: "googleBooks", raw: { volumeInfo: { description } } }, likes);
    assert(!reason.startsWith("You liked"), description);
  }
});

check("keep real plot evidence before a keyword footer or after an endorsement", () => {
  const likes = [{ title: "Art Club", action: "like", tags: ["building"] }];
  const reason = recommendationReason({ title: "The Workshop", source: "googleBooks", raw: { volumeInfo: {
    description: '“They build a bridge!” —Reviewer. Two friends build a robot. Search terms: robots, bridges, machines',
  } } }, likes);
  assert(reason.includes("build a robot") && !reason.includes("bridge"), reason);
});

check("catalog credits preserve plot passages and a team-up needs both sides", () => {
  const like = { title: "Crew", action: "like", narrativeTraits: ["team_formation"] };
  for (const credit of ["OCLC", "Back cover", "Provided by publisher"]) {
    const book = { title: "Partners", source: "localLibrary", displayDescription: '"Two strangers join forces to escape"--' + credit + '.' };
    assert(recommendationReason(book, [like]).includes("join forces"), credit);
    assert(!recommendationReason(book, [{ ...like, narrativeTraits: [] }]).includes("You liked"), "missing Like evidence");
  }
});

check("an incidental clue does not establish a mystery plot", () => {
  const like = { title: "Secret Files", action: "like", genres: ["Mystery"] };
  const book = { title: "Letters", source: "localLibrary", description: "She passes along clues in her drawings." };
  assert(!recommendationReason(book, [like]).includes("You liked"), "missing investigation");
  assert(recommendationReason({ ...book, description: "She follows the clues to solve a murder." }, [like]).includes("Secret Files"), "missed explicit investigation");
});

check("all enabled source adapters use existing description metadata", () => {
  assert(sourceFiles.googleBooks.includes("description: description || undefined"), "Google Books description is not forwarded");
  assert(sourceFiles.openLibrary.includes("description,"), "Open Library description is not forwarded");
  assert(sourceFiles.kitsu.includes("description: synopsis || undefined"), "Kitsu synopsis is not forwarded");
  assert(sourceFiles.comicVine.includes("description: description || undefined"), "Comic Vine description is not forwarded");
  assert(sourceFiles.nyt.includes("description: book.description"), "NYT description is not forwarded");
  assert(
    sourceFiles.localLibrary.includes("adaptLocalCollectionSourceRecord") &&
      localCollectionPresentationSource.includes("description: record.description"),
    "Local Collection description is not forwarded",
  );
});

check("recommendation card exposes complementary About and Save controls", () => {
  assert(swipeSource.includes('accessibilityLabel="About this book"'), "About this book control is missing");
  assert(swipeSource.includes("style={styles.aboutRecommendationButton}"), "upper-left About control style is missing");
  assert(swipeSource.includes("localCollectionDetailDescription(candidate)"), "renderer does not use the shared presentation-safe description adapter");
  assert(swipeSource.includes("style={[styles.saveRecommendationButton, currentRecommendationSaved && styles.saveRecommendationButtonSaved]}"), "existing Save control changed");
  assert(swipeSource.includes('accessibilityLabel={currentRecommendationSaved ? "Saved to My List" : "Save recommendation to My List"}'), "Save behavior accessibility contract changed");
});

check("description opens in a closable modal without navigation", () => {
  assert(swipeSource.includes("setShowRecommendationDescription(true)"), "description modal does not open");
  assert(swipeSource.includes("setShowRecommendationDescription(false)"), "description modal does not close");
  assert(swipeSource.includes("}, [currentRecKey]);"), "description modal does not reset when the recommendation changes");
  assert(swipeSource.includes("recommendationDescriptionScroll"), "long descriptions are not scroll-contained");
  assert(!/About this book[\s\S]{0,500}(?:router\.|Linking\.)/.test(swipeSource), "description control navigates away");
});

check("oversized description artifacts use authenticated compressed shared publishing", () => {
  assert(localCollectionStorageSource.includes("useCompression"), "oversized collection routing is missing");
  assert(localCollectionStorageSource.includes("saveCompressedSharedLibraryCollectionWithDiagnostics"), "oversized collections are not compressed");
  assert(librarySharingClientSource.includes('new CompressionStream("gzip")'), "browser gzip encoding is missing");
  assert(localCollectionApiSource.includes('body.artifactEncoding !== "gzip-base64"'), "API compressed payload contract is missing");
  assert(localCollectionApiSource.includes("gunzipSync"), "API does not decode compressed artifacts");
  assert(localCollectionApiSource.includes("gzipSync"), "API does not compress private-Blob fallback responses");
  assert(localCollectionApiSource.includes('req.query.compressed'), "API compressed read fallback is missing");
  assert(librarySharingClientSource.includes('searchParams.set("compressed", "1")'), "client does not use compressed private-Blob reads");
  assert(localCollectionApiSource.includes("MAX_DECOMPRESSED_ARTIFACT_BYTES"), "compressed upload expansion limit is missing");
  assert(adminSource.includes("Published and verified using compressed transfer"), "admin does not report compressed publishing");
  assert(!adminSource.includes("Shared publish blocked:"), "admin still blocks description-rich shared artifacts");
});

const compressedFixture = await encodeGzipBase64Json({
  schemaVersion: "local_collection_recommendation_v1",
  records: [{ localId: "local-1", title: "Known Local Book", description: "A catalog summary survives compressed publishing." }],
});
check("compressed shared publishing preserves description content", () => {
  assert(typeof compressedFixture === "string" && compressedFixture.length > 0, "fixture was not compressed");
  const decoded = JSON.parse(gunzipSync(Buffer.from(compressedFixture, "base64")).toString("utf8"));
  assert(
    decoded.records[0].description === "A catalog summary survives compressed publishing.",
    "description changed during compressed transport",
  );
});

console.log(`\nRecommendation description regressions: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
