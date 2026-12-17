// Build local-only inputs. Keep catalog descriptions and all histories out of git.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadStudy, read, digest } = require('./fixtures.cjs');
const ts = require('typescript');
const [dir, destination] = process.argv.slice(2);
assert(dir && destination, 'Usage: node scripts/quality/discovery-inputs.cjs STUDY_DIR NEW_FILE');
function offline() { throw Error('Offline experiment'); }
globalThis.fetch = offline;
require('node:net').Socket.prototype.connect = offline;
require('node:dgram').Socket.prototype.send = offline;
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText, file);
const { restoreTraits } = require('./restoreTraits.cjs');
const { fixture, inputs } = loadStudy(dir);
assert.deepEqual(fixture, require('./study.json'));
const age = { 'K–2': 'kids', 'Pre-Teens': 'preteens', Teens: 'teens', Adults: 'adult', 'YVHS Teens': 'teens' };
const sessions = {};
const books = [];
for (const [key, { band, signals, books: results }] of Object.entries(inputs)) {
  assert(age[band]);
  const votes = restoreTraits(age[band], signals);
  sessions[key] = { band, votes, judgments: results.map(({ title }, i) =>
    [title, fixture.sessions[key].grades[i]]) };
  for (const { title, synopsis } of results) books.push({ band, title, synopsis });
}

// Separate stress test on the union of raw responses in each public band.
// Ignore the query text, its original reader, result position, snippets and scores.
const provider = [];
const captures = read(path.join(dir, 'google.json'));
assert.equal(Object.keys(captures).length, 8);
const providerKeys = [];
for (const [id, responses] of Object.entries(captures)) {
  const key = 'post386/' + id;
  const { band } = sessions[key];
  assert(band !== 'YVHS Teens' && responses.length);
  providerKeys.push(key);
  for (const { rows } of responses) {
    assert(rows.length);
    for (const { volumeInfo: v } of rows) {
      if (v?.title) provider.push({ band, title: v.title, synopsis: v.description || '' });
    }
  }
}
const payload = { sessions, books, provider, providerKeys };
fs.writeFileSync(destination, JSON.stringify({ ...payload, sourceHash: digest(payload) }), { flag: 'wx' });
console.log('Prepared', Object.keys(sessions).length, 'sessions and', providerKeys.length, 'provider histories');
