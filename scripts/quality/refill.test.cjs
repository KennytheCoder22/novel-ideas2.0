const assert = require('node:assert/strict');
const test = require('node:test');
const { reserve, refill } = require('./refill.cjs');

test('edition markers collapse before the limit while sequels stay distinct', () => {
  const description = 'A detective investigates the disappearance of the missing ship in the fog.';
  const meta = () => ({ author: 'Author', description });
  const { titles } = reserve(['Case /', 'Case / #4', 'River (Paperback)', 'River', 'Third'],
    [], meta, 3);
  assert.deepEqual(titles, ['Case /', 'River (Paperback)', 'Third']);
  assert.deepEqual(reserve(['Story / BOOK 1', 'Story / BOOK 2', 'Other / #3'],
    ['Story', 'Other / #2'], () => ({})).titles, ['Story / BOOK 2', 'Other / #3']);
});

test('unrelated works and unsupported later volumes are not merged', () => {
  const titles = ['Case / #4', 'Book (Paperback)'];
  const result = reserve(titles, ['Case', 'Book'], t => ({ author: t.startsWith('Book (') ? 'B' : 'A' }));
  assert.deepEqual(result.titles, titles);
});

test('retries use fresh titles, keep prior order and obey the engine', async () => {
  const result = await refill(['K'], ['A','B','C','D','E','F'], async titles => ({
    admitted: titles.filter(t => t !== 'A'),
    scores: { C: 1, D: 2, E: 3, F: 4 },
    list: ['K', ...titles.filter(t => 'CDF'.includes(t)).reverse()],
  }));
  assert.deepEqual(result.kept, ['C','D','F']);
  assert.deepEqual(result.rounds.flatMap(r => r.rejected.map(x => x.stage)), ['source','pre-score','selection']);
  assert.deepEqual(result.rounds.flatMap(r => r.fresh), ['A','B','C','D','E','F']);
});

test('a conflicting retry cannot displace an accepted work', async () => {
  const result = await refill(['K'], ['A','B','C','D'], async titles => ({
    admitted: titles, scores: { A: 1, D: 2 }, list: titles.includes('D') ? ['K','D'] : ['K','A'],
  }));
  assert.deepEqual(result.kept, ['A']);
  assert.deepEqual(result.trial.list, ['K','A']);
});

test('repeated rejection exhausts a bounded queue without forcing filler', async () => {
  const { titles } = reserve(Array.from({ length: 50 }, (_, i) => String(i)), [], () => ({}));
  const result = await refill([], titles, async () => ({ admitted: [], scores: {}, list: [] }));
  assert.equal(result.rounds.length, 4);
  assert.deepEqual(result.kept, []);
});
