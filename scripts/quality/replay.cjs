// Run from the repository root. No search adapters, app initialization or analytics.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadStudy } = require('./fixtures.cjs');
const { compare } = require('./benchmark.cjs');
const frozen = require('./study.json');
const [dir, destination] = process.argv.slice(2);
assert(dir && destination, 'Usage: node replay.cjs STUDY_DIRECTORY NEW_ORDERS.json');
function offline() { throw Error('Network disabled during benchmark'); }
globalThis.fetch = offline;
require('node:net').Socket.prototype.connect = offline;
require('node:dgram').Socket.prototype.send = offline;
const { fixture, inputs } = loadStudy(dir);
assert.deepEqual(fixture, frozen, 'Study differs from the frozen benchmark');

const ts = require('typescript');
require.extensions['.ts'] = (module, file) => {
  const result = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
  });
  module._compile(result.outputText, file);
};
const root = path.resolve('app/recommender-v2');
const { buildTasteProfile } = require(path.join(root, 'tasteProfile.ts'));
const { scoreCandidates } = require(path.join(root, 'score.ts'));

function rank({ band, signals, books }) {
  const local = band === 'YVHS Teens';
  const ageBand = { 'K–2': 'kids', 'Pre-Teens': 'preteens', Teens: 'teens',
    Adults: 'adult', 'YVHS Teens': 'teens' }[band];
  assert(ageBand);
  signals = require("./restoreTraits.cjs").restoreTraits(ageBand, signals);
  const profile = buildTasteProfile({ ageBand, signals, localLibraryCurationTrusted: local });
  // Only common fields available across every historical capture. Source is a proxy.
  const candidates = books.map(({ id, title, synopsis }) => ({
    id: String(id), title, description: synopsis, source: local ? 'localLibrary' : 'googleBooks',
    creators: [], genres: [], themes: [], tones: [], characterDynamics: [], formats: [],
    diagnostics: {}, raw: {}
  }));
  const scored = scoreCandidates(candidates, profile);
  assert(scored.every(c => Number.isFinite(c.score)), 'Non-finite score');
  return scored.map(c => Number(c.id));
}

const orders = Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, rank(input)]));
const output = { inputHash: frozen.inputHash, orders };
compare(output); // Reject dropped, repeated, unknown or missing positions before writing.
fs.writeFileSync(destination, JSON.stringify(output, null, 2) + '\n', { flag: 'wx' });
console.log('Scored', Object.keys(orders).length, 'frozen pools offline');
