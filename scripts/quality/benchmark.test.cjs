const test = require('node:test');
const assert = require('node:assert/strict');
const { captured, compare, validate } = require('./benchmark.cjs');
const { digest } = require('./fixtures.cjs');
const study = require('./study.json');
const blend = require('./blend.json');
const scores = require('./score-aa47c54.json');

test('six complete batches retain original votes, skips, titles and judgments', () => {
  assert.equal(digest(study), 'bc9792199463f48476530ff77a3e93de716c6c79fb6279a76416e0e53ebf54ad');
  const { rows, byReader } = compare(captured());
  assert.equal(rows.length, 72);
  assert.equal(rows.reduce((n,r) => n + r.cards, 0), 2236);
  assert.equal(rows.filter(r => r.band === 'YVHS Teens').length, 24);
  assert(Object.values(byReader).every(r => r.sessions === 6));
  const sparse = rows.find(r => r.key === 'post386/Y1');
  assert.deepEqual([sparse.cards, sparse.ratings], [63, 5]);
});

test('captured control reproduces both baselines without false alarms', () => {
  const { current, historical, rows } = compare(captured());
  assert.deepEqual(current.before, { strong: [4,14,24], covered: [4,9,10], weak5: 13, unverified5: 1 });
  assert.deepEqual(historical.before, { strong: [37,89,135], covered: [37,50,55], weak5: 52, unverified5: 7 });
  assert(rows.every(r => !r.flags.length));
});

test('aggregate blend gains cannot hide the reader who loses the only strong book', () => {
  const { current, historical, rows } = compare(blend);
  assert.deepEqual(current.after.strong, [6,18,28]);
  assert.deepEqual(current.lostCoverage5, ['post386/K1']);
  assert.deepEqual(current.gainedCoverage5, ['post386/Y1']);
  assert.deepEqual(rows[0].out, ['Louise, The Adventures of a Chicken']);
  assert.deepEqual([rows[0].before.first, rows[0].after.first], [4,7]);
  assert.deepEqual(historical.after.strong, [41,91,135]);
  assert(historical.regressions.includes('post381/T2'));
  assert(rows.filter(r => r.batch !== 'post386').every(r => r.before.strong[2] === r.after.strong[2]));
});

test('within-five demotion remains visible with unchanged membership', () => {
  const trial = captured();
  trial.orders['post386/K2'] = [3,2,1,4,5,6,7,8,9,10];
  const result = compare(trial);
  assert.deepEqual(result.current.lostCoverage5, []);
  assert.deepEqual(result.byReader.K2.regressions, ['post386/K2']);
  assert(result.rows[1].flags.includes('first-strong-later'));
});

test('a matched scorer comparison is deterministic and free of regressions', () => {
  const result = compare(scores, scores);
  assert.deepEqual(result.current.before.strong, [4,13,23]);
  assert.deepEqual(result.historical.before.strong, [26,84,135]);
  assert(result.rows.every(r => !r.flags.length));
  assert.deepEqual(result, compare(scores, scores));
});

test('reject incomplete, mixed or invalid evidence and orders', () => {
  for (const invalid of [[], [1,2,3,4,4], [1,2,3,4,6], [1,2,3,4,'5']]) {
    const trial = captured();
    trial.orders['dec11/T1'] = invalid;
    assert.throws(() => compare(trial), /permutation/);
  }
  const partial = captured();
  delete partial.orders['post381/Y3'];
  assert.throws(() => compare(partial), /72 sessions/);
  assert.throws(() => compare({ ...captured(), inputHash: 'wrong' }), /snapshot/);
  const altered = structuredClone(study);
  altered.sessions['dec10/Y1'].grades = 'SSSS?';
  assert.throws(() => validate(altered), /Unknown grade/);
});
