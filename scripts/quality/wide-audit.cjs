// Apply judgments only after all retrieval and ranking has finished.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { read, digest } = require('./fixtures.cjs');
const [input, prior, wide, destination] = process.argv.slice(2);
assert(destination, 'Usage: node wide-audit.cjs INPUTS PRIOR_SEMANTIC WIDE_SEMANTIC NEW_CSV');
const { sourceHash, ...data } = read(input);
assert.equal(digest(data), sourceHash);
const old = read(prior), next = read(wide);
for (const run of [old, next]) {
  assert.equal(run.sourceHash, sourceHash);
  assert.equal(run.method, 'semantic');
  assert.deepEqual(Object.keys(run.study), Object.keys(data.sessions));
  assert.deepEqual(Object.keys(run.provider), data.providerKeys);
}
const labels = new Map();
const id = (k, title) => JSON.stringify([k, title]);
for (const [k, s] of Object.entries(data.sessions)) {
  for (const [t, grade] of s.judgments) labels.set(id(k, t), grade);
}
const top = row => row.list.slice(0, 5);
function apply(run, grades) {
  const needed = new Set();
  for (const [k, row] of Object.entries(run.study)) {
    for (const title of top(row.filled).slice(row.before.list.length)) {
      if (!labels.has(id(k, title))) needed.add(id(k, title));
    }
  }
  for (const [keys, title, grade, why] of grades) {
    assert(['S', 'P', 'W', 'U'].includes(grade) && why);
    for (const k of keys.split(' ')) {
      assert(needed.delete(id(k, title)), 'Unexpected or duplicate grade ' + id(k, title));
      labels.set(id(k, title), grade);
    }
  }
  assert.deepEqual([...needed], []);
}
const first = require('./semantic-grades.json');
assert.equal(first.length, 16);
apply(old, first);
apply(next, require('./wide-grades.json'));

const rows = [['scope','session','keyword @5','prior @5','expanded @5','lost strong titles','new weak titles',
  'fewer strong','later first strong','shorter list','prior top five','expanded top five']];
for (const scope of ['study','provider']) {
  const totals = ['','',''], flags = {};
  for (const [k, r] of Object.entries(next[scope])) {
    const prev = old[scope][k];
    assert.deepEqual(r.keyword, prev.keyword);
    assert.deepEqual(r.before, prev.before);
    for (const v of [r, prev]) assert.deepEqual(v.filled.list, [...v.before.list, ...v.added]);
    if (scope === 'provider') assert.deepEqual(r.filled, prev.filled);
    const lists = [r.before, prev.filled, r.filled].map(top);
    const grades = lists.map((list,i) => {
      const marks = list.map(t => labels.get(id(k,t)) || '?').join('');
      totals[i] += marks;
      return marks;
    });
    const diff = (i,j,g) => lists[i].filter((t,n) => grades[i][n] === g && !lists[j].includes(t));
    const lost = diff(1,2,'S'), weak = diff(2,1,'W');
    const count = str => str.split('S').length - 1;
    const fewer = count(grades[2]) < count(grades[1]);
    const later = (grades[2].padEnd(5,'?')+'S').indexOf('S') > (grades[1].padEnd(5,'?')+'S').indexOf('S');
    const shorter = r.filled.list.length < prev.filled.list.length;
    const reasons = {fewer, later, shorter, lostTitle: lost.length, newWeak: weak.length,
      lostAll: grades[1].includes('S') && !grades[2].includes('S'),
      gained: count(grades[2]) > count(grades[1]), firstStrong: !grades[1].includes('S') && grades[2].includes('S')};
    for (const [reason, flag] of Object.entries(reasons)) if (flag) (flags[reason] ??= []).push(k);
    rows.push([scope,k,...grades,lost.join(' | '),weak.join(' | '),fewer,later,shorter,...lists.slice(1).map(l => l.join(' | '))]);
  }
  console.log(scope, totals.map(s => Object.fromEntries([...new Set(s)].map(g => [g, s.split(g).length-1]))), JSON.stringify(flags));
}
fs.writeFileSync(destination, rows.map(row => row.map(v => '"' + String(v).replaceAll('"','""') + '"').join(',')).join('\r\n')+'\r\n', { flag: 'wx' });
