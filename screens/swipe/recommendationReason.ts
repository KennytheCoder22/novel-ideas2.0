import type { NormalizedCandidate, SwipeSignalV2 } from "../../app/recommender-v2/types";
import { cleanRecommendationDescription } from "./recommendationDescription";

type BookDetails = Pick<NormalizedCandidate, "title" | "source" | "description" | "displayDescription" | "raw">;

type Feature = {
  label: string;
  like: RegExp;
  book: RegExp;
};

// The book patterns are intentionally narrower than the swipe tags. A generic
// label such as "adventure" is not enough to make a claim about a book.
const FEATURES: readonly Feature[] = [
  { label: "racial injustice", like: /\b(?:systemic injustice|racial injustice|racism|social justice|race and justice)\b/, book: /\b(?:justice system differently|racial injustice|racial discrimination|racism|police (?:brutality|shooting))\b/i },
  { label: "competitive sports", like: /\b(?:sports?|football|soccer|basketball|baseball|volleyball|team competition)\b/, book: /\b(?:basketball players?|(?:basketball|football|soccer|baseball|volleyball) team|(?:plays?|playing|play|try out for|go out for) (?:the )?(?:basketball|football|soccer|baseball|volleyball)|(?:varsity|wrestling) team|teen wrestlers|(?:canoe|canoeing) race|go(?:es)? out for the sport)\b/i },
  { label: "young people facing danger", like: /\b(?:survival|high stakes|dystopian)\b/, book: /\b(?:teens?|teenagers?|young \w+)[^.!?]{0,85}\b(?:desperate battle|deadly threat|fight(?:s|ing)? to survive)\b/i },
  { label: "space travel or life in space", like: /\b(?:sci fi|science fiction|space|interstellar|spacecraft|space survival|aliens?)\b/, book: /\b(?:space ?ships?|spacecraft|space station|astronauts?|outer space|interstellar)\b/i },
  { label: "scientific experiments or discoveries", like: /\b(?:science|science fiction|experiments?|scientific discovery|science problem solving|technology)\b/, book: /\b(?:scientific (?:experiment|discovery)|science experiment|laboratory experiment|unexplained fossil|mysterious fossil)\b/i },
  { label: "a mystery to solve", like: /\b(?:myster(?:y|ies)|detective|crime solving|investigation|whodunit|clues?)\b/, book: /\b(?:detectives?|investigat(?:es?|ing|ion)|clues?|solv(?:e|es|ing) (?:a|the|this) (?:mystery|case|murder)|find out who|new mystery|unsolved (?:case|crime|murder))\b/i },
  { label: "crime and its consequences", like: /\b(?:crime|murder|heist|criminal|detective|legal drama)\b/, book: /\b(?:murder(?:ed|er)?|criminals?|committing a crime|stolen (?:money|jewels)|heist)\b/i },
  { label: "a fight for survival", like: /\b(?:surviv(?:al|e)|dystopian|post apocalypse|survival game)\b/, book: /\b(?:survival|(?:must|to|can) survive|fight(?:s|ing)? (?:for survival|to survive)|fight(?:s|ing)? for (?:their|his|her) li(?:fe|ves)|stay alive)\b/i },
  { label: "a competition", like: /\b(?:competition|contest|tournament|arena|survival game|sports)\b/, book: /\b(?:competition|contest|tournament|compete(?:s|d)? (?:in|against|for)|entered in the race)\b/i },
  { label: "magic", like: /\b(?:fantasy|magical?|witch(?:es)?|wizards?|fairy tale|mythology)\b/, book: /\b(?:magic(?:al)?|witch(?:es)?|wizards?|enchanted|casts? a spell)\b/i },
  { label: "ghosts or hauntings", like: /\b(?:paranormal|supernatural|ghosts?|haunted|gothic|spooky)\b/, book: /\b(?:ghosts?|haunted|haunting|spirits of the dead)\b/i },
  { label: "a game world", like: /\b(?:video games?|gaming|sandbox|game world|virtual reality)\b/, book: /\b(?:video games?|videogames?|game world|virtual reality|minecraft villager)\b/i },
  { label: "a friendship", like: /\b(?:friends?|friendship|found family|loyal friends)\b/, book: /\b(?:friendship|best friends?|childhood friends?|unlikely friends?|becomes? friends?|befriends?)\b/i },
  { label: "school life", like: /\b(?:school|school life|school story|classmates|middle school)\b/, book: /\b(?:classmates?|school class|new school|middle school|high school|first day of school|at school)\b/i },
  { label: "a humorous story", like: /\b(?:comedy|comic humor|humou?r(?:ous)?|silly|funny|playful)\b/, book: /\b(?:humou?rous|hilarious|school pranks?|hypnotiz(?:e|es) their principal|laugh[- ]out[- ]loud|comic misadventures?)\b/i },
  { label: "animals in the story", like: /\b(?:animals?|animal friends|animal companionship|talking animals?)\b/, book: /\b(?:talking animals?|animals? (?:who|that) (?:talk|speak)|hippos?|hippopotamuses|ducks?|ducklings?|bears?|cats?|dogs?|mice|rabbits?|penguins?)\b/i },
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

function sharedStoryReason(description: string, likedTitle: string): string | undefined {
  const reference = description.match(/\b(?:sequel|follow[- ]up) to\b([^.!?]+)/i)?.[1];
  if (reference && normalized(likedTitle).split(" ").length >= 2 && hasPhrase(reference, likedTitle)) {
    return "You liked “" + likedTitle + ".” The description identifies this book as its sequel.";
  }

  // A possessive title can name a character. Require a second distinctive
  // phrase from that same title before connecting it to another book.
  const match = /^((?:Miss|Mrs\.?|Ms\.?|Mr\.?|Dr\.?|Professor) [\p{Lu}][\p{L}-]+)[’']s .+ ([\p{Lu}][\p{L}-]+ [\p{Lu}][\p{L}-]+)$/u.exec(likedTitle);
  if (match && hasPhrase(description, match[1]) && hasPhrase(description, match[2])) {
    return "You liked “" + likedTitle + ".” This book’s description features " + match[1] + " and the " + match[2] + ".";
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

export function recommendationReason(candidate: BookDetails, swipes: readonly SwipeSignalV2[]): string {
  const fallback = candidate.source === "localLibrary"
    ? "The library’s catalog details don’t show a specific match to your Likes."
    : "The available book details don’t show a specific match to your Likes.";
  const likes = swipes.filter((swipe) => swipe.action === "like" && swipe.title?.trim());
  if (!likes.length) return fallback;

  const description = actualDescription(candidate);
  if (!description || REFERENCE_DESCRIPTION.test(description) || REFERENCE_TITLE.test(candidate.title)) return fallback;

  const likedFeatures = likes.map((swipe) => ({
    title: swipe.title!.trim(),
    genre: normalized((swipe.genres ?? []).join(" ")),
    text: normalized([...(swipe.tags ?? []), ...(swipe.themes ?? []),
      ...(swipe.tones ?? []), ...(swipe.characterDynamics ?? [])].join(" ")),
  }));
  for (const { title } of likedFeatures) {
    const sharedStory = sharedStoryReason(description, title);
    if (sharedStory) return sharedStory;
  }

  // Keep common name abbreviations within their sentence.
  const sentenceText = description.replace(/\b(Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr)\.(?=\s+[A-Z])/g, "$1\u0000");
  const sentences = (sentenceText.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) ?? [sentenceText])
    .map((sentence) => sentence.replace(/\u0000/g, "."));
  for (const feature of FEATURES) {
    const like = likedFeatures.find(({ genre }) => feature.like.test(genre))
      ?? likedFeatures.find(({ text }) => feature.like.test(text));
    if (!like) continue;
    for (const sentence of sentences.slice(0, 12)) {
      if (/\b(?:for fans of|if you (?:liked?|loved?))\b/i.test(sentence)) continue;
      const match = feature.book.exec(sentence);
      if (!match) continue;
      const beforeMatch = sentence.slice(Math.max(0, match.index - 28), match.index);
      if (/\b(?:no|not|never|without)\s+(?:\w+\s+){0,2}$/i.test(beforeMatch)) continue;
      const excerpt = evidenceExcerpt(sentence, match).replace(/^"+|"+$/g, "").replace(/\*\*/g, "");
      const punctuation = /[.!?…]$/.test(excerpt) ? "" : ".";
      return "You liked “" + like.title + ".” This book features " + feature.label
        + ". Its description says, “" + excerpt + punctuation + "”";
    }
  }

  return fallback;
}
