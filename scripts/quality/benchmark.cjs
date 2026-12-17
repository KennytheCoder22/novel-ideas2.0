const assert = require('node:assert/strict');
const { parseArgs } = require('node:util');
const { writeFileSync } = require('node:fs');
const { read } = require('./fixtures.cjs');
const study = require('./study.json');
const readers = 'K1 K2 P1 P2 T1 T2 A1 A2 Y1 Y2 Y3 Y4'.split(' ');
const batches = ['post386', 'dec10', 'dec11', 'dec15', 'post377', 'post381'];
const keys = batches.flatMap(batch => readers.map(id => batch + '/' + id));
const cuts = [1, 3, 5];

function validate(fixture) {
  assert.deepEqual(Object.keys(fixture.profiles).sort(), [...readers].sort());
  assert.deepEqual(Object.keys(fixture.sessions).sort(), [...keys].sort());
  for (const key of keys) {
    const { titles, grades, history } = fixture.sessions[key];
    const size = key.startsWith('post386/') && !key.startsWith('post386/A') ? 10 : 5;
    assert.equal(titles.length, size, key);
    assert.equal(new Set(titles).size, size, key);
    assert(titles.every(t => typeof t === 'string' && t.trim()), key);
    assert.equal(grades.length, size, key);
    assert(/^[SPWU]+$/.test(grades), 'Unknown grade in ' + key);
    assert(history.length && history.every(([title, action]) =>
      title && ['like', 'dislike', 'skip'].includes(action)), 'Invalid history in ' + key);
  }
}
validate(study);

function captured() {
  return { inputHash: study.inputHash, orders: Object.fromEntries(keys.map(key =>
    [key, study.sessions[key].titles.map((_, i) => i + 1)])) };
}

function checkOrders(input) {
  assert.equal(input.inputHash, study.inputHash, 'Wrong study snapshot');
  assert.deepEqual(Object.keys(input.orders).sort(), [...keys].sort(), 'Expected all 72 sessions exactly once');
  for (const key of keys) {
    const order = input.orders[key];
    const n = study.sessions[key].titles.length;
    assert(Array.isArray(order) && order.length === n && new Set(order).size === n &&
      order.every(i => Number.isInteger(i) && i >= 1 && i <= n),
      key + ' requires a permutation of original positions 1 through ' + n);
  }
}

function measure(session, order) {
  const grades = order.map(i => session.grades[i - 1]).join('');
  const first = grades.indexOf('S') + 1 || null;
  const strong = cuts.map(k => [...grades.slice(0, k)].filter(g => g === 'S').length);
  return { order, grades, first, strong, weak: grades.slice(0,5).split('W').length - 1,
    unknown: grades.slice(0,5).split('U').length - 1 };
}

function summarize(rows) {
  const sum = fn => rows.reduce((n, row) => n + fn(row), 0);
  const stats = side => ({
    strong: cuts.map((_,i) => sum(r => r[side].strong[i])),
    covered: cuts.map((_,i) => sum(r => Number(r[side].strong[i] > 0))),
    weak5: sum(r => r[side].weak), unverified5: sum(r => r[side].unknown)
  });
  return { sessions: rows.length, before: stats('before'), after: stats('after'),
    regressions: rows.filter(r => r.flags.length).map(r => r.key),
    lostCoverage5: rows.filter(r => r.flags.includes('lost-coverage@5')).map(r => r.key),
    gainedCoverage5: rows.filter(r => !r.before.strong[2] && r.after.strong[2]).map(r => r.key) };
}

function compare(candidate, baseline = captured()) {
  checkOrders(candidate);
  checkOrders(baseline);
  const rows = keys.map(key => {
    const [batch, id] = key.split('/');
    const session = study.sessions[key];
    const before = measure(session, baseline.orders[key]);
    const after = measure(session, candidate.orders[key]);
    const flags = [];
    if (before.strong[2] && !after.strong[2]) flags.push('lost-coverage@5');
    cuts.forEach((k,i) => {
      if (after.strong[i] < before.strong[i]) flags.push('fewer-strong@' + k);
    });
    if (before.first && after.first > before.first) flags.push('first-strong-later');
    if (after.weak > before.weak) flags.push('more-weak@5');
    if (after.unknown > before.unknown) flags.push('more-unverified@5');
    const displaced = (a,b) => a.order.slice(0,5).filter(i =>
      session.grades[i-1] === 'S' && !b.order.slice(0,5).includes(i)).map(i => session.titles[i-1]);
    return { key, batch, id, band: study.profiles[id][0], cards: session.history.length,
      ratings: session.history.filter(([,v]) => v !== 'skip').length, before, after, flags,
      out: displaced(before, after), in: displaced(after, before) };
  });
  const group = field => Object.fromEntries([...new Set(rows.map(r => r[field]))].map(v =>
    [v, summarize(rows.filter(r => r[field] === v))]));
  return { inputHash: study.inputHash, cuts, current: summarize(rows.slice(0,12)),
    historical: summarize(rows.slice(12)), byReader: group('id'), byBatch: group('batch'),
    byBand: group('band'), rows };
}

function print(result) {
  for (const [name, stats] of [['Current', result.current], ['Historical', result.historical]]) {
    const pair = fn => fn(stats.before) + ' -> ' + fn(stats.after);
    console.log(name, stats.sessions, 'sessions | Strong @1/3/5', pair(x => x.strong.join('/')),
      '| sessions with a Strong @1/3/5', pair(x => x.covered.join('/')),
      '| Weak/Unverified @5', pair(x => x.weak5 + '/' + x.unverified5));
  }
  console.log('Current readers and changed historical sessions | first Strong | Strong @1/3/5');
  for (const r of result.rows) {
    if (r.batch !== 'post386' && r.before.grades === r.after.grades) continue;
    console.log(r.key, r.before.first ?? '-', '->', r.after.first ?? '-',
      '|', r.before.strong.join('/'), '->', r.after.strong.join('/'), r.flags.join(', '));
    if (r.out.length || r.in.length) console.log('  Strong out:', r.out.join(', ') || '-', '| in:', r.in.join(', ') || '-');
  }
  console.log('Sessions flagged:', result.rows.filter(r => r.flags.length).length,
    '| lost all Strong @5:', result.current.lostCoverage5.join(', ') || 'none');
}

if (require.main === module) {
  const { values } = parseArgs({ options: {
    candidate: { type: 'string' }, against: { type: 'string' }, json: { type: 'string' },
    strict: { type: 'boolean' }, 'allow-regressions': { type: 'boolean' }
  }});
  assert(!values.against || values.candidate, 'Specify --candidate when using --against');
  assert(!(values.strict && values['allow-regressions']), 'Choose one regression policy');
  const result = compare(values.candidate ? read(values.candidate) : captured(),
    values.against ? read(values.against) : captured());
  print(result);
  if (values.json) writeFileSync(values.json, JSON.stringify(result, null, 2) + '\n');
  if (!values['allow-regressions'] && result.rows.some(r =>
    values.strict ? r.flags.length : r.flags.includes('lost-coverage@5'))) process.exitCode = 2;
}
module.exports = { validate, compare, captured };
