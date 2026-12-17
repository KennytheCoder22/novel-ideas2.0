const assert = require('node:assert/strict');
const test = require('node:test');
const { fillVacancies } = require('./expansion-policy.cjs');

test('full lists keep every keyword and its position', () => {
  assert.deepEqual(fillVacancies(['A', 'B'], ['X', 'A'], new Set(['X'])), ['A', 'B']);
});

test('a longer slate that displaces a keyword is rejected', () => {
  assert.deepEqual(fillVacancies(['A', 'B'], ['X', 'A', 'Y'], new Set(['X', 'Y'])), ['A', 'B']);
});

test('extend only from the final engine slate in engine order', () => {
  const base = Object.freeze(['B', 'A']);
  const extras = new Set(['filtered', 'X', 'Y']);
  assert.deepEqual(fillVacancies(base, ['Y', 'A', 'X', 'B', 'other'], extras), ['B', 'A', 'Y', 'X']);
});

test('empty lists need a surviving candidate', () => {
  assert.deepEqual(fillVacancies([], [], new Set(['X'])), []);
  assert.deepEqual(fillVacancies([], ['X'], new Set(['X'])), ['X']);
});
