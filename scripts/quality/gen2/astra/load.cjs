// Local-only TypeScript loader. Launch from a clean checkout, no UI or analytics.
'use strict';
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
function offline() { throw Error('No network in offline study'); }
globalThis.fetch = offline;
require('node:net').Socket.prototype.connect = offline;
require('node:dgram').Socket.prototype.send = offline;
require.extensions['.ts'] = (m, filename) => m._compile(ts.transpileModule(
  fs.readFileSync(filename, 'utf8'),
  { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }
).outputText, filename);
const local = s => require(path.resolve(s));
const { cardIdentityKey, cardCategoryFromTags } = local('data/swipeDecks/cardMetadata.ts');
const src = fs.readFileSync('screens/SwipeDeckScreen.tsx', 'utf8');
const start = src.indexOf('function formatFromTagsForV2');
const end = src.indexOf('type TwentyQAxis', start);
assert(start > 0 && end > start);
const code = ts.transpileModule(src.slice(start, end), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
const convert = new Function('cardIdentityKey', 'cardCategoryFromTags', code + '\nreturn swipeHistoryToV2Signals;')(cardIdentityKey, cardCategoryFromTags);
const bands = { K: ['kids','k2'], P: ['preteens','36'], T: ['teens','ms_hs'], A: ['adult','adult'], Y: ['teens','ms_hs'] };
function cards(b) {
  const deck = Object.values(local('data/swipeDecks/' + bands[b][1] + '.ts')).find(d => d?.cards);
  return deck.cards;
}
if (require.main === module) {
  for (const band of 'KPTA') {
    const rows = cards(band).map((c,i) => i + ':' + c.title + '/' + cardCategoryFromTags(c).slice(0,2));
    console.log(band, rows.join('  '));
  }
}
module.exports = { fs, path, assert, local, convert, cards, bands, cardCategoryFromTags };
