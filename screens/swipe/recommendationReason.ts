import type { AgeBandV2, NormalizedCandidate, SwipeSignalV2 } from "../../app/recommender-v2/types";
import { cleanRecommendationDescription } from "./recommendationDescription";
import { verifiedSeriesWork } from "./verifiedBookSeries";

type BookDetails = Pick<NormalizedCandidate, "title" | "source" | "description" | "displayDescription" | "raw">
  & Partial<Pick<NormalizedCandidate, "creators">>;

type Feature = {
  label: string;
  like: RegExp;
  book: RegExp;
  useStoryEvidence?: boolean;
  specificity?: "broad" | "specific";
  likeTag?: string;
};

const SPACE_LIKE = /\b(?:outer space|space (?:travel|flight|exploration|survival|station|opera|politics|western)|interstellar|spacecraft|space ?ships?|astronauts?)\b/;

// The book patterns are intentionally narrower than the swipe tags. A generic
// label such as "adventure" is not enough to make a claim about a book.
const FEATURES: readonly Feature[] = [
  { label: "racial injustice", specificity: "specific", like: /\b(?:systemic injustice|racial injustice|racism|social justice|race and justice)\b/, book: /\b(?:justice system differently|racial injustice|racial discrimination|racism|police (?:brutality|shooting))\b/i },
  { label: "competitive sports", like: /\b(?:sports?|football|soccer|basketball|baseball|volleyball|team competition)\b/, book: /\b(?:basketball players?|(?:basketball|football|soccer|baseball|volleyball) team|(?:plays?|playing|play|try out for|go out for) (?:the )?(?:basketball|football|soccer|baseball|volleyball)|(?:varsity|wrestling) team|teen wrestlers|(?:canoe|canoeing) race|go(?:es)? out for the sport)\b/i },
  { label: "young people facing danger", like: /\b(?:survival|high stakes|dystopian)\b/, book: /\b(?:teens?|teenagers?|young \w+)[^.!?]{0,85}\b(?:desperate battle|deadly threat|fight(?:s|ing)? to survive)\b/i },
  { label: "space travel or life in space", specificity: "specific", like: SPACE_LIKE, book: /\b(?:space ?ships?|starships?|spacecraft|space station|astronauts?|outer space|interstellar)\b/i, useStoryEvidence: true },

  {
    label: "inventions or building things", specificity: "specific",
    like: /\b(?:inventions?|inventing|inventors?|engineering|construction|building things)\b/,
    likeTag: "building",
    book: /\b(?:invent(?:s|ed|ing)? (?:whatever|something)|(?:invent(?:s|ed|ing)?|build(?:s|ing)?|built|design(?:s|ed|ing)?) (?:an? |their |his |her )?(?:robots?|rockets?|machines?|vehicles?|cars?|bridges?|contraptions?|gadgets?|airplanes?|bathtubs?))\b/i,
    useStoryEvidence: true,
  },
  { label: "scientific experiments or discoveries", specificity: "specific", like: /\b(?:science|science fiction|experiments?|scientific discovery|science problem solving|technology)\b/, book: /\b(?:scientific (?:experiment|discovery)|science experiment|laboratory experiment|unexplained fossil|mysterious fossil)\b/i },
  { label: "a mystery to solve", useStoryEvidence: true, like: /\b(?:myster(?:y|ies)|detective|crime solving|investigation|case solving|whodunn?it|clues?)\b/, book: /\b(?:detectives?(?! agency\b)|investigat(?:es?|ing|ion)|(?:follow|follows|piece together|look for) (?:the )?clues|trail of clues|solv(?:e|es|ing) (?:a|the|this) (?:mystery|case|murder)|find out who|new mystery|unsolved (?:case|crime|murder))\b/i },
  { label: "crime and its consequences", like: /\b(?:crime|murder|heist|criminal|detective|legal drama)\b/, book: /\b(?:murder(?:ed|er)?|criminals|criminal (?:organization|gang|tycoon|mastermind)|committing a crime|stolen (?:money|jewels)|heist)\b/i },
  { label: "a fight for survival", useStoryEvidence: true, like: /\b(?:surviv(?:al|e)|dystopian|post apocalypse|survival game)\b/, book: /\b(?:survival|(?:must|to|can) survive|fight(?:s|ing)? (?:for survival|to survive)|fight(?:s|ing)? for (?:their|his|her) li(?:fe|ves)|stay alive)\b/i },
  { label: "a competition", like: /\b(?:competition|contest|tournament|arena|survival game|sports)\b/, book: /\b(?:competition|contest|tournament|compete(?:s|d)? (?:in|against|for)|entered in the race)\b/i },
  { label: "magic", useStoryEvidence: true, like: /\b(?:fantasy|magic(?:al)?|witch(?:es)?|wizards?|fairy tale|mythology)\b/, book: /\b(?:magic(?:al)?|sorcerers?|witch(?:es)?|wizards?|enchanted|casts? a spell)\b/i },
  { label: "ghosts or hauntings", like: /\b(?:paranormal|supernatural|ghosts?|haunted|gothic|spooky)\b/, book: /\b(?:ghosts?|haunted|haunting|spirits of the dead)\b/i },
  { label: "a game world", like: /\b(?:video games?|gaming|sandbox|game world|virtual reality)\b/, book: /\b(?:video games?|videogames?|game world|virtual reality|minecraft villager)\b/i },
  { label: "people teaming up", like: /\b(?:teamwork|team up|team formation|team building|found family team|loyal crew|unlikely allies)\b/, book: /\b(?:join(?:s|ing)? forces|team(?:s|ing)? up|band together|work together|unlikely allies)\b/i, useStoryEvidence: true },
  { label: "a friendship", specificity: "broad", like: /\b(?:friends?|friendship|found family|loyal friends)\b/, book: /\b(?:friendship|best friends?|childhood friends?|unlikely friends?|becomes? friends?|befriends?)\b/i },
  { label: "school life", specificity: "broad", like: /\b(?:school|school life|school story|classmates|middle school)\b/, book: /\b(?:classmates?|school class|new school|middle school|high school|first day of school|at school)\b/i },
  { label: "a humorous story", specificity: "broad", like: /\b(?:comedy|comic humor|humou?r(?:ous)?|silly|funny|playful)\b/, book: /\b(?:humou?rous|hilarious|very funny|practical jokes?|pranks|hypnotiz(?:e|es) their principal|laugh[- ]out[- ]loud|comic misadventures?)\b/i },
  { label: "animals in the story", specificity: "broad", like: /\b(?:animals?|animal friends|animal companionship|talking animals?)\b/, book: /\b(?:talking animals?|animals? (?:who|that) (?:talk|speak)|hippos?|hippopotamuses|ducks?|ducklings?|bears?|cats?|dogs?|mice|rabbits?|penguins?)\b/i },
  { label: "a historical setting", like: /\b(?:historical|period drama|historical fiction|history)\b/, book: /\b(?:set in (?:the )?(?:1[5-9]\d{2}|19[0-8]\d)s?|revolutionary war|civil war|world war (?:i{1,2}|one|two)|postwar hollywood)\b/i },
  { label: "a romance", like: /\b(?:romance|romantic|love story|love triangle)\b/, book: /\b(?:falls? in love|first love|love story|love triangle|romantic relationship|a romance)\b/i },
];

const REFERENCE_DESCRIPTION = /^(?:(?:an? )?(?:bachelor(?:'s)? thesis|master(?:'s)? thesis|seminar paper|dissertation|study guide|bibliography|bachelorarbeit|seminararbeit)\b|(?:this|the) (?:dissertation|study guide|bibliography)\b)/i;
const REFERENCE_TITLE = /\b(?:cumulated from the book bulletin|collected novels and stories of|university of .+ publications in)\b/i;

function normalized(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim();
}

function hasPhrase(text: string, value: string): boolean {
  const phrase = normalized(value);
  return Boolean(phrase) && (" " + normalized(text) + " ").includes(" " + phrase + " ");
}

function actualDescription(candidate: BookDetails): string {
  if (candidate.source === "googleBooks") {
    // Google search snippets may quote a different work inside an indexed publication.
    const raw = candidate.raw as { volumeInfo?: { description?: unknown } } | undefined;
    return cleanRecommendationDescription(raw?.volumeInfo?.description);
  }
  return cleanRecommendationDescription(candidate.displayDescription || candidate.description);
}

const COMPARISON_OR_PROMOTION = /\b(?:fans of|for [^.!?]{1,55} readers who|praise for|from the author of|if you (?:like[ds]?|love[ds]?)|perfect for (?:readers|fans) of|reminiscent of|compared (?:to|with)|readers of|bestselling author of)\b/i;
const CROSSOVER_ACTION = /\b(?:adventures? with|alongside|teams? up with|team(?:s|ing)? up to fight with|teaming up with|join(?:s|ing)? forces with|cross(?:es|ing)? paths with|guest[- ]stars?|guest[- ]starring)\b/gi;
const CROSSOVER_ENTITIES = [
  { like: /^(?:the )?avengers(?: |$)/, mention: /\b(?:new |young |mighty )?avengers\b/i },
  { like: /^spider man(?: |$)/, mention: /\bspider[- ]man\b/i },
  { like: /^(?:the )?batman(?: |$)/, mention: /\b(?:batman|bruce wayne)\b/i },
  { like: /^superman(?: |$)/, mention: /\b(?:superman|clark kent)\b/i },
];

function isPromotional(sentence: string): boolean {
  return COMPARISON_OR_PROMOTION.test(sentence);
}

function isNegated(sentence: string, index: number): boolean {
  const beforeMatch = sentence.slice(Math.max(0, index - 32), index);
  return /\b(?:no|not|never|without|(?:do|does|did)n['’]t)\s+(?:\w+\s+){0,3}$/i.test(beforeMatch);
}

function descriptionSentences(description: string): string[] {
  // Discard trailing sales copy before splitting. Initials in keyword lists
  // can otherwise make a fragment look like a new sentence.
  const prose = description.split(/\b(?:(?:key\s*words?|search terms|tags|also by|series order|reviews?)\s*[:：–—-]|what readers are saying\b|about the author\b|series awards\b)/i)[0];
  // Remove attributed praise, but keep the following synopsis.
  const sentenceText = prose
    .replace(/(["”])\s*--\s*(?:provided by (?:the )?publisher|publisher|catalog(?:ue)?r|OCLC|back cover|book jacket)\.?\s*$/i, "$1")
    .replace(/["“][^"”]{1,700}["”]\s*(?:[—–]|--?)\s*(?=[A-Z])/g, " ")
    .replace(/^from the (?:bestselling )?author of [^.!?]{1,140} comes (?=\w)/i, "")
    .replace(/\s+(?:that[’']s |is )?perfect for [“"]?fans of\b.*?(?:[.!?](?=\s|$)|$)/gi, ".")
    .replace(/\b(Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr)\.(?=\s+[A-Z])/g, "$1\u0000");
  return (sentenceText.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) ?? [sentenceText])
    .slice(0, 12).map((sentence) => sentence.replace(/\u0000/g, ".").trim())
    .filter(isStoryPassage);
}

function isStoryPassage(sentence: string): boolean {
  if (!sentence || isPromotional(sentence)) return false;
  if (/\b(?:the author (?:is|was|has)|(?:author|illustrator) bio|(?:astronaut|author) [\w-]+ [\w-]+ (?:flew|was|has))\b/i.test(sentence)) return false;

  const lengths = sentence.split(/[,;|•]/).map(part => part.trim().split(/\s+/).length);
  // Unlabelled search terms are dense runs of short phrases, unlike
  // narrative sentences with multiple clauses.
  if (lengths.length >= 3 && lengths.every(length => length <= 5)
      && !/\b(?:a|an|the|is|was|are|were|but|with|to|who)\b/i.test(sentence)) return false;
  if (lengths.length >= 7 && lengths.filter(length => length <= 5).length >= lengths.length * 0.75) return false;
  return true;
}

function storyQuote(likedTitle: string, sentence: string, match: RegExpExecArray): string {
  return "You liked “" + likedTitle + ".” The description says, “" + quotedExcerpt(sentence, match) + "”";
}

function seriesReason(sentences: string[], likedTitle: string): string | undefined {
  const title = normalized(likedTitle);
  const root = normalized(likedTitle.split(":")[0]).replace(/^the /, "");
  const series = root.split(" ").join("[^a-z0-9]+");
  const seriesReference = root ? new RegExp(
    "\\b(?:in|of|from|after|before|set in|returns? to)\\s+(?:the\\s+)?" + series
      + "\\s+(?:series|trilogy|saga|universe|world)\\b", "i",
  ) : undefined;
  for (const sentence of sentences) {
    const direct = /\b(?:sequel|prequel|follow[- ]up|companion) to\b\s+(.+)/i.exec(sentence);
    if (direct && !isNegated(sentence, direct.index) && title.split(" ").length >= 2) {
      const reference = normalized(direct[1]);
      if (reference === title || reference.startsWith(title + " ")) return storyQuote(likedTitle, sentence, direct);
    }
    const reference = seriesReference?.exec(sentence);
    if (reference && !isNegated(sentence, reference.index)) return storyQuote(likedTitle, sentence, reference);
  }

  // A possessive title can name a character. Require two distinctive names.
  const characters = /^((?:Miss|Mrs\.?|Ms\.?|Mr\.?|Dr\.?|Professor) [\p{Lu}][\p{L}-]+)[’']s .+ ([\p{Lu}][\p{L}-]+ [\p{Lu}][\p{L}-]+)$/u.exec(likedTitle);
  const synopsis = sentences.join(" ");
  if (characters && hasPhrase(synopsis, characters[1]) && hasPhrase(synopsis, characters[2])) {
    return "You liked “" + likedTitle + ".” This book’s description features " + characters[1] + " and the " + characters[2] + ".";
  }
}

function crossoverReason(sentences: string[], likedTitle: string): string | undefined {
  const title = normalized(likedTitle);
  const entity = CROSSOVER_ENTITIES.find((entry) => entry.like.test(title));
  if (!entity) return;
  for (const sentence of sentences) {
    for (const action of sentence.matchAll(CROSSOVER_ACTION)) {
      if (isNegated(sentence, action.index)) continue;
      const start = action.index + action[0].length;
      const participants = sentence.slice(start, start + 90).split(/[;.!?]|\b(?:but|although|while|rather than|instead of)\b/i)[0];
      const mention = entity.mention.exec(participants);
      if (mention && !isNegated(participants, mention.index)) {
        mention.index += start;
        return storyQuote(likedTitle, sentence, mention);
      }
    }
  }
}

function evidenceExcerpt(sentence: string, match: RegExpExecArray): string {
  if (sentence.length <= 160) return sentence.trim();
  const start = Math.min(Math.max(0, match.index - 45), sentence.length - 155);
  const end = Math.min(sentence.length, start + 155);
  const slice = sentence.slice(start, end);
  const excerpt = slice.replace(start > 0 ? /^\S*\s*/ : /^$/, "").replace(end < sentence.length ? /\s+\S*$/ : /$/, "");
  return (start > 0 ? "…" : "") + excerpt.trim() + (end < sentence.length ? "…" : "");
}

function quotedExcerpt(sentence: string, match: RegExpExecArray): string {
  const text = evidenceExcerpt(sentence, match).replace(/^"+|"+$/g, "").replace(/\*\*/g, "");
  return text + (/[.!?…]$/.test(text) ? "" : ".");
}

function verifiedSeriesReason(candidate: BookDetails, likes: readonly SwipeSignalV2[]): string | undefined {
  const book = verifiedSeriesWork(candidate.title, candidate.creators ?? []);
  if (!book) return;
  const liked = likes.find((swipe) => {
    if (!swipe.title || !swipe.bookAuthor) return false;
    const work = verifiedSeriesWork(swipe.title, [swipe.bookAuthor]);
    return work?.series === book.series && work.title !== book.title;
  });
  if (!liked) return;
  const detail = book.kind === "collection"
    ? "This book collects stories set in the world of the " + book.series + " series."
    : book.prequel
      ? "This is a prequel in the " + book.series + " series."
      : "This is book " + book.volume + " in the " + book.series + " series.";
  return "You liked “" + liked.title!.trim() + ".” " + detail;
}

const SPACE_CATALOG_SUBJECT = /^(?:astronauts?|astronautics|space (?:travel|flights?|exploration|stations?)|(?:exploration of )?outer space)(?: in fiction)?$/;

function kidsCatalogSpaceSubject(candidate: BookDetails): string | undefined {
  const raw = candidate.raw as {
    rawOpenLibraryDoc?: { subject?: unknown; subject_facet?: unknown };
    volumeInfo?: { categories?: unknown };
  } | undefined;
  const catalogFields = candidate.source === "openLibrary"
    ? [raw?.rawOpenLibraryDoc?.subject, raw?.rawOpenLibraryDoc?.subject_facet]
    : candidate.source === "googleBooks" ? [raw?.volumeInfo?.categories] : [];
  // The provider's own subjects describe this record. Retrieval terms and
  // inferred themes alone cannot support an explanation.
  return catalogFields.flatMap((field) => Array.isArray(field) ? field : [])
    .filter((value): value is string => typeof value === "string")
    .flatMap((value) => value.split(/\/|,|\s+--\s+/))
    .map((value) => value.trim())
    .find((value) => SPACE_CATALOG_SUBJECT.test(normalized(value)));
}

const SPACE_STORY = /\b(?:(?:travel(?:s|ed|led|ing|ling)?|journey(?:s|ed|ing)?|flies|fly(?:ing)?|flew|launch(?:es|ed|ing)?)(?: (?:to|into|through) (?:outer )?space| (?:to|into) (?:earth )?orbit)|(?:mission|voyage) (?:to|into|through) (?:outer )?space)\b/i;
const OTHER_WORK_REFERENCE = /\b(?:(?:author|creator)s? of|(?:sequel|prequel|follow[- ]up|companion) to)\b[^,;:—]*$/i;

function kidsCatalogSpaceStory(candidate: BookDetails, description: string, likedTitle: string): string | undefined {
  const raw = candidate.raw as { rawOpenLibraryDoc?: { description?: string | { value?: string } } } | undefined;
  const docDescription = raw?.rawOpenLibraryDoc?.description;
  const synopsis = candidate.source === "googleBooks"
    ? description // actualDescription reads the volume description and ignores search snippets.
    : candidate.source === "openLibrary"
      ? cleanRecommendationDescription(typeof docDescription === "string" ? docDescription : docDescription?.value)
      : "";
  if (!synopsis || REFERENCE_DESCRIPTION.test(synopsis)) return;
  for (const sentence of descriptionSentences(synopsis)) {
    const match = SPACE_STORY.exec(sentence);
    if (!match || isNegated(sentence, match.index)) continue;
    if (OTHER_WORK_REFERENCE.test(sentence.slice(0, match.index))) continue;
    return storyQuote(likedTitle, sentence, match);
  }
}

export function recommendationReason(
  candidate: BookDetails,
  swipes: readonly SwipeSignalV2[],
  ageBand?: AgeBandV2,
): string {
  const fallback = candidate.source === "localLibrary"
    ? "The library’s catalog details don’t show a specific match to your Likes."
    : "The available book details don’t show a specific match to your Likes.";
  const likes = swipes.filter((swipe) => swipe.action === "like" && swipe.title?.trim());
  if (!likes.length) return fallback;

  const description = actualDescription(candidate);
  if (REFERENCE_DESCRIPTION.test(description) || REFERENCE_TITLE.test(candidate.title)) return fallback;
  const verifiedSeries = verifiedSeriesReason(candidate, likes);
  if (verifiedSeries) return verifiedSeries;

  const likedFeatures = likes.map((swipe) => ({
    title: swipe.title!.trim(),
    genre: normalized((swipe.genres ?? []).join(" ")),
    story: normalized((swipe.storyEvidence ?? []).join(" ")),
    traits: normalized((swipe.narrativeTraits ?? []).join(" ")),
    tags: [...(swipe.tags ?? []), ...(swipe.themes ?? [])].map(normalized),
    text: normalized([...(swipe.tags ?? []), ...(swipe.themes ?? []),
      ...(swipe.tones ?? []), ...(swipe.characterDynamics ?? [])].join(" ")),
  }));
  const sentences = descriptionSentences(description);
  for (const { title } of likedFeatures) {
    const series = seriesReason(sentences, title);
    if (series) return series;
  }
  for (const { title } of likedFeatures) {
    const crossover = crossoverReason(sentences, title);
    if (crossover) return crossover;
  }

  // Rank the passage and its anchor together. A specific story action
  // outranks a broad resemblance even when the latter appears first.
  const options: { strength: number; reason: string }[] = [];
  for (const feature of FEATURES) {
    // Anchor evidence breaks ties within a tier. The strongest specific
    // match can score nine, below a verified Kids space action.
    const specificity = feature.specificity === "specific" ? 6 : feature.specificity === "broad" ? 0 : 3;
    for (const sentence of sentences) {
      const match = feature.book.exec(sentence);
      if (!match || isNegated(sentence, match.index) || OTHER_WORK_REFERENCE.test(sentence.slice(0, match.index))) continue;
      for (const like of likedFeatures) {
        const story = feature.useStoryEvidence && feature.like.test(like.story);
        const trait = feature.useStoryEvidence && feature.like.test(like.traits);
        const tag = feature.likeTag && like.tags.includes(feature.likeTag);
        if (!story && !trait && !tag && !feature.like.test(like.genre) && !feature.like.test(like.text)) continue;
        const shared = hasPhrase([like.genre, like.text, story ? like.story : ""].join(" "), match[0]);
        const strength = specificity + (story || tag ? 1 : trait ? 0.5 : 0) + (shared ? 1 : 0) + (feature.like.test(like.genre) ? 1 : 0);
        options.push({
          strength,
          reason: "You liked “" + like.title + ".” This book features " + feature.label
            + ". Its description says, “" + quotedExcerpt(sentence, match) + "”",
        });
      }
    }
  }

  if (ageBand === "kids") {
    const subject = kidsCatalogSpaceSubject(candidate);
    for (const { title, tags, story, genre } of likedFeatures) {
      if (!tags.includes("space") && !tags.some(tag => SPACE_LIKE.test(tag)) && !SPACE_LIKE.test(story) && !SPACE_LIKE.test(genre)) continue;
      const passage = kidsCatalogSpaceStory(candidate, description, title);
      if (passage) options.push({ strength: 10, reason: passage });
      if (subject) options.push({
        strength: 5,
        reason: "You liked “" + title + ".” This book’s catalog lists “" + subject + "” as a subject.",
      });
    }
  }
  return options.sort((a, b) => b.strength - a.strength)[0]?.reason ?? fallback;
}
