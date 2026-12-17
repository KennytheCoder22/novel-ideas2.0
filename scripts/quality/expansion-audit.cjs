// Read judgments only after both sets of ranked results are frozen.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { read, digest } = require('./fixtures.cjs');
const [inputs, semantic, keyword, output] = process.argv.slice(2);
assert(output, 'Usage: node expansion-audit.cjs INPUTS SEMANTIC_REPORT KEYWORD_REPORT NEW_CSV');
const { sourceHash, ...data } = read(inputs);
assert.equal(sourceHash, digest(data));
const trial = read(semantic), comparison = read(keyword);
assert.equal(trial.method, 'semantic');
assert.equal(comparison.method, 'keyword');
const csv = [['pool', 'session', 'control grades @5', 'extra keyword grades @5', 'semantic grades @5',
  'semantic additions (rank, grade, title)', 'control list', 'unprotected strong losses @5', 'unprotected new weak @5']];
for (const scope of ['study', 'provider']) {
  const keys = scope === 'study' ? Object.keys(data.sessions) : data.providerKeys;
  for (const report of [trial, comparison]) {
    assert.equal(report.sourceHash, sourceHash);
    assert.deepEqual(Object.keys(report[scope]), keys);
  }
  for (const key of keys) {
    const a = trial[scope][key], b = comparison[scope][key];
    assert.deepEqual(a.before, b.before);
    assert.deepEqual(a.keyword, b.keyword);
    assert.equal(a.catalog, b.catalog);
    for (const row of [a, b]) {
      assert.deepEqual(row.filled.list, [...row.before.list, ...row.added]);
      assert(row.added.every(t => row.extras.some(x => x.title === t && x.admitted && x.rank && Number.isFinite(x.score))));
    }
    const grades = new Map(data.sessions[key].judgments);
    csv.push([scope, key, a.before.grades, b.filled.grades, a.filled.grades,
      a.added.map(t => '#' + (1 + a.filled.list.indexOf(t)) + ' ' + (grades.get(t) || '?') + ' ' + t).join(' | '),
      a.before.list.join(' | '), a.lost.join(' | '), a.newWeak.join(' | ')]);
  }
  for (const report of [trial, comparison]) {
    const rows = Object.values(report[scope]);
    const additions = rows.map(r => r.filled.grades.slice(r.before.grades.length)).join('');
    console.log(scope, report.method, keys.length, 'sessions, new top-five grades', additions.split('').sort().join(''));
  }
}
fs.writeFileSync(output, csv.map(row => row.map(v => '"' + v.replaceAll('"', '""') + '"').join(',')).join('\r\n') + '\r\n',
  { flag: 'wx' });
