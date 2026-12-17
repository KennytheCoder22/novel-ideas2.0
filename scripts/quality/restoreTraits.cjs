// Old captures predate narrativeTraits. Rejoin only uniquely identified deck cards
// after verifying the frozen inputs. Preserve every historical rating and tag.
const { cardIdentityKey, cardCategoryFromTags } = require('../../data/swipeDecks/cardMetadata.ts');
const cache = new Map();
function restoreTraits(ageBand, signals) {
  const deckName = { kids: 'k2', preteens: '36', teens: 'ms_hs', adult: 'adult' }[ageBand];
  if (!cache.has(deckName)) {
    const deck = Object.values(require('../../data/swipeDecks/' + deckName + '.ts')).find(d => d?.cards);
    cache.set(deckName, deck.cards);
  }
  return signals.map(signal => {
    if (signal.action === 'skip' || signal.narrativeTraits) return signal;
    const matches = cache.get(deckName).filter(c => cardIdentityKey(c) === signal.id);
    if (matches.length && matches.every(c => !c.semantic?.storyTraits?.length && !c.semantic?.characterTraits?.length)) return signal;
    const category = cardCategoryFromTags({ tags: signal.tags.map(t => 'media:' + t)
      .filter(t => /^media:(movie|movies|tv|show|game|games|anime|podcast|podcasts)$/.test(t)) });
    const cards = matches.length > 1 ? matches.filter(c => cardCategoryFromTags(c) === category) : matches;
    if (cards.length !== 1) throw new Error('Ambiguous or missing replay card ' + signal.id);
    const { characterTraits = [], storyTraits = [] } = cards[0].semantic || {};
    return { ...signal, narrativeTraits: [...characterTraits, ...storyTraits] };
  });
}
module.exports = { restoreTraits };
