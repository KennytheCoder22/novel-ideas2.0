// Keep provider prose and local catalog data out of Git.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');

const read = path => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function loadStudy(dir) {
  const current = read(join(dir, 'sessions.json'));
  const archive = read(join(dir, 'archive.json'));
  const profiles = Object.fromEntries(current.map(s => [s.id, s.profile.slice(1)]));
  const sessions = {};
  const inputs = {};
  for (const s of [...current, ...archive]) {
    const key = (s.batch ?? 'post386') + '/' + s.id;
    assert(!sessions[key], 'Duplicate session ' + key);
    const books = s.books.map(({ title, synopsis }, i) => ({ id: i + 1, title, synopsis }));
    const history = s.signals.map(({ title, action }) => [title, action]);
    const titles = books.map(b => b.title);
    sessions[key] = { history, titles, grades: s.books.map(b => b.grade).join('') };
    inputs[key] = { band: profiles[s.id][0], signals: s.signals, books };
  }
  return { fixture: { profiles, sessions, inputHash: digest(inputs) }, inputs };
}

module.exports = { loadStudy, read, digest };
if (require.main === module) {
  const { fixture } = loadStudy(process.argv[2]);
  // One record per line for readable changes to a frozen session.
  const entries = Object.entries(fixture.sessions).map(([k,v]) =>
    '    ' + JSON.stringify(k) + ': ' + JSON.stringify(v));
  require('node:fs').writeFileSync(process.argv[3], '{\n  "profiles": ' + JSON.stringify(fixture.profiles, null, 2)
    + ',\n  "sessions": {\n' + entries.join(',\n') + '\n  },\n  "inputHash": "'
    + fixture.inputHash + '"\n}\n');
}
