// Run only in a fresh Node process. All providers are local fixture transports.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { read } = require('./fixtures.cjs');
const [dir, marc, destination] = process.argv.slice(2);
assert(destination, 'Usage: node school-catalog.cjs STUDY_DIR MARC NEW_REPORT');
const offline = () => { throw Error('Network disabled in expansion experiment'); };
global.fetch = offline;
require('node:net').Socket.prototype.connect = offline;
require('node:dgram').Socket.prototype.send = offline;
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText, file);

const { importLocalCollectionMarc } = require('../../lib/localCollection/importMarc.ts');
const { acceptedRecords: records } = importLocalCollectionMarc({ marcBinary: fs.readFileSync(marc) });
const rows = records.filter(r => r.title && r.description && r.author && r.callNumber && r.shelvingLocation);
const saved = new Map();
for (const session of read(path.join(dir,'sessions.json')).filter(s => s.id.startsWith('Y'))) {
  for (const {card,title} of session.books) {
    const [,author,location] = card.split('\n');
    saved.set(title, {author, location});
  }
}
const matches = rows.filter(r => saved.get(r.title)?.author === r.author &&
  saved.get(r.title).location === r.shelvingLocation + ' • ' + r.callNumber);
console.log(records.length, rows.length, saved.size, new Set(matches.map(r => r.title)).size);
assert(new Set(matches.map(r => r.title)).size >= saved.size * .8, 'Verify school export against the study');
const catalog = rows.map(({title, author, description, localId, subjects, genres, audience, readingLevel,
  publicationYear, isbn13, shelvingLocation, callNumber}) => ({title, author, description, localId, subjects,
  genres, audience, readingLevel, publicationYear, isbn13, shelvingLocation, callNumber}));
fs.writeFileSync(destination, JSON.stringify(catalog), { flag: 'wx' });
