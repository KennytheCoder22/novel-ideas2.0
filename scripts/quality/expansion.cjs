// Run only in a fresh Node process. All providers are local fixture transports.
const assert = require('node:assert/strict');
const { fillVacancies } = require('./expansion-policy.cjs');
const { reserve, refill } = require('./refill.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { read, digest, loadStudy } = require('./fixtures.cjs');
const [dir, inputsFile, planFile, destination, schoolFile] = process.argv.slice(2);
assert(destination, 'Usage: node expansion.cjs STUDY_DIR INPUTS PLAN NEW_REPORT [SCHOOL]');
const offline = () => { throw Error('Network disabled in expansion experiment'); };
global.fetch = offline;
require('node:net').Socket.prototype.connect = offline;
require('node:dgram').Socket.prototype.send = offline;
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText, file);

const { sourceAdapters } = require('../../app/recommender-v2/sources/index.ts');
const scoring = require('../../app/recommender-v2/score.ts');
const storage = require('../../lib/localCollection/storage.ts');
const { runRecommenderV2 } = require('../../app/recommender-v2/engine.ts');
const { googleBooks, localLibrary } = sourceAdapters;
const score = scoring.scoreCandidates;
const { sourceHash, ...data } = read(inputsFile);
const plan = read(planFile);
assert.equal(sourceHash, digest(data));
assert.equal(plan.sourceHash, sourceHash);
assert.deepEqual(loadStudy(dir).fixture, require('./study.json'));
assert.deepEqual(Object.keys(plan.study), Object.keys(data.sessions));
assert.deepEqual(Object.keys(plan.provider), data.providerKeys);
const google = read(path.join(dir, 'google.json'));
const scopeById = {
  K: ['kids', 'k2'], P: ['preteens', '36'], T: ['teens', 'ms_hs'],
  A: ['adult', 'adult'], Y: ['teens', 'ms_hs'],
};

// Keep only captured metadata. Sparse public records still have to pass
// the normal missing-author gate. Never manufacture a local shelf location.
const publicRows = new Map(), school = new Map();
const ref = (band, title) => JSON.stringify([band, title]);
for (const { band, title, synopsis } of data.books) {
  const key = ref(band, title);
  if (!publicRows.has(key)) publicRows.set(key, { id: digest(key), volumeInfo: { title, description: synopsis } });
}
for (const { id, books } of read(path.join(dir, 'sessions.json'))) {
  const { band } = data.sessions['post386/' + id];
  for (const { title, synopsis, card } of books) {
    const [, author, location] = card.split('\n');
    const key = ref(band, title);
    if (id.startsWith('Y')) {
      const [shelvingLocation, callNumber] = location.split(' • ');
      if (shelvingLocation && callNumber) school.set(title, {
        title, author, localId: digest(key), description: synopsis, shelvingLocation, callNumber,
      });
    } else if (author) {
      publicRows.set(key, { id: digest(key), volumeInfo: { title, description: synopsis, authors: [author] } });
    }
  }
}
// Only supplemental retrieval sees the expanded inventory. Preserve every
// keyword source response, including holes in the historical metadata.
const supplementSchool = new Map(school);
if (plan.schoolHash) {
  assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(schoolFile)).digest('hex'), plan.schoolHash);
  const saved = new Set(data.books.filter(b => b.band === 'YVHS Teens').map(b => b.title));
  const unique = new Map();
  for (const r of read(schoolFile)) {
    if (!saved.has(r.title)) unique.set(r.title, unique.has(r.title) ? null : r);
  }
  for (const [title, r] of unique) if (r) supplementSchool.set(title, r);
}
const volumes = new Map();
for (const [id, responses] of Object.entries(google)) {
  const { band } = data.sessions['post386/' + id];
  for (const { rows } of responses) for (const row of rows) {
    const v = row.volumeInfo;
    const key = ref(band, v.title);
    if (!volumes.has(key) || (v.description || '').length > (volumes.get(key).volumeInfo.description || '').length) {
      volumes.set(key, row);
    }
  }
}

async function run(key, scope, additions) {
  const id = key.split('/')[1];
  const [ageBand, deckKey] = scopeById[id[0]];
  const { band, votes } = data.sessions[key];
  const { keyword } = plan[scope][key];
  const local = id.startsWith('Y');
  const used = new Set(), missing = new Set(), scored = new Map(), original = [], admitted = [];
  const source = local ? 'localLibrary' : 'googleBooks';
  const adapter = local ? localLibrary : googleBooks;
  function rows(titles, isKeyword) {
    const inventory = isKeyword ? school : supplementSchool;
    if (local) return titles.flatMap(t => inventory.has(t) ? [inventory.get(t)] : []);
    return titles.map(t => {
      const k = ref(band, t);
      const row = volumes.get(k) || ((scope === 'study' || (!isKeyword && plan.schoolHash)) && publicRows.get(k));
      assert(row, t);
      return row;
    });
  }

  async function retrieve(titles, isKeyword, args) {
    const records = rows(titles, isKeyword);
    let served = false;
    storage.loadLocalCollectionRecommendationArtifact = async libraryId => {
      assert.equal(libraryId, 'yvhs');
      return { records: structuredClone(records), metadata: { sourceFormat: 'marc21' } };
    };
    global.fetch = async url => {
      assert(!local);
      const q = new URL(url).searchParams.get('q');
      let items;
      if (scope === 'provider' && isKeyword) {
        const match = google[id].find(r => r.q === q);
        if (!match) missing.add(q);
        else used.add(q);
        items = match?.rows || [];
      } else {
        // Return this independent fixed pool once, not once per keyword.
        items = served ? [] : records;
        served = true;
      }
      return Response.json({ kind: 'books#volumes', items, totalItems: items.length });
    };
    return adapter.search(...args);
  }

  // Run both sets independently through source admission so additional hits
  // cannot short-circuit keyword fallback queries or the local adapter's cutoff.
  sourceAdapters[source] = { ...adapter, search: async (...args) => {
    const base = await retrieve(keyword, true, args);
    original.push(...base.rawItems.map(x => x.title));
    if (!additions.length) return base;
    const supplement = await retrieve(additions, false, args);
    const seen = new Set(base.rawItems.map(x => x.title));
    const extras = supplement.rawItems.filter(x => !seen.has(x.title));
    admitted.push(...extras.map(x => x.title));
    if (!extras.length) return base;
    const rawItems = [...base.rawItems, ...extras];
    return { ...base, status: 'succeeded', rawItems,
      diagnostics: { ...base.diagnostics, status: 'succeeded', rawCount: rawItems.length } };
  }};
  scoring.scoreCandidates = (candidates, profile) => {
    const ranked = score(candidates, profile);
    for (const c of ranked) scored.set(c.title, c.score);
    return ranked;
  };
  try {
    const result = await runRecommenderV2({
      ageBand, deckKey, signals: votes, limit: 10, requestId: id, diversitySeed: id,
      ...(local ? { libraryId: 'yvhs', localLibraryCurationTrusted: true } : {}),
      enabledSources: { googleBooks: !local, localLibrary: local, mock: false, openLibrary: false,
        kitsu: false, comicVine: false, nyt: false },
    });
    assert.equal(missing.size, 0, JSON.stringify([...missing]));
    if (scope === 'provider') assert.equal(used.size, google[id].length);
    if (local) assert(result.items.every(item => item.callNumber && item.shelvingLocation));
    const list = result.items.map(item => item.title);
    assert(list.every(t => scored.has(t)), 'Unscored output in ' + key);
    return { original, admitted, scores: Object.fromEntries(scored), list };
  } finally {
    global.fetch = offline;
    scoring.scoreCandidates = score;
    sourceAdapters[source] = adapter;
  }
}

async function compare(key, scope) {
  const control = await run(key, scope, []);
  const { keyword, queue, extra: initial } = plan[scope][key];
  async function evaluate(titles) {
    const result = await run(key, scope, titles);
    assert.deepEqual(result.original, control.original, key + ' keyword retrieval changed');
    for (const [title, value] of Object.entries(control.scores)) {
      assert.equal(result.scores[title], value, key + ' keyword score changed for ' + title);
    }
    return result;
  }
  const { band, votes } = data.sessions[key];
  const metadata = title => band === 'YVHS Teens' ? supplementSchool.get(title)
    : (volumes.get(ref(band, title)) || publicRows.get(ref(band, title)))?.volumeInfo;
  const rated = votes.filter(v => ['like', 'dislike'].includes(v.action)).map(v => v.title);
  const pool = queue && reserve(queue, [...keyword, ...rated], metadata);
  const { trial, extra, rounds, kept } = pool ? await refill(control.list, pool.titles, evaluate)
    : { trial: await evaluate(initial), extra: initial };
  assert(extra.length <= 3 && extra.every(t => !keyword.includes(t)));
  if (scope === 'provider') {
    assert.deepEqual(keyword, google[key.split('/')[1]].flatMap(r => r.rows.map(x => x.volumeInfo.title).filter(Boolean)));
  }
  const eligible = fillVacancies(control.list, trial.list, new Set(trial.admitted));
  const extended = kept ? control.list.concat(kept) : eligible;
  assert.deepEqual([...extended].sort(), [...eligible].sort());
  assert.deepEqual(extended.slice(0, control.list.length), control.list);
  const added = extended.slice(control.list.length);
  assert(added.every(t => extra.includes(t) && Number.isFinite(trial.scores[t])));
  const labels = new Map(data.sessions[key].judgments);
  function summary(list) {
    const top = list.slice(0, 5);
    return { list, grades: top.map(t => labels.get(t) || '?').join(''),
      strong: top.filter(t => labels.get(t) === 'S'), weak: top.filter(t => labels.get(t) === 'W') };
  }
  const before = summary(control.list), after = summary(trial.list);
  const filled = summary(extended);
  return { before, after, filled, added, keyword, rounds, duplicates: pool?.duplicates, catalog: plan[scope][key].catalog,
    filledGained: filled.strong.filter(t => !before.strong.includes(t)),
    filledNewWeak: filled.weak.filter(t => !before.weak.includes(t)), keywordCount: keyword.length, admittedKeywords: control.original,
    unlocated: key.split('/')[1].startsWith('Y') ? [...keyword.filter(t => !school.has(t)), ...extra.filter(t => !supplementSchool.has(t))] : [],
    extras: extra.map(title => ({ title, admitted: trial.admitted.includes(title),
      score: trial.scores[title] ?? null, rank: trial.list.indexOf(title) + 1 || null })),
    lost: before.strong.filter(t => !after.strong.includes(t)),
    gained: after.strong.filter(t => !before.strong.includes(t)),
    newWeak: after.weak.filter(t => !before.weak.includes(t)),
    displaced: before.list.slice(0, 5).filter(t => !after.list.slice(0, 5).includes(t)),
    shorter: trial.list.length < control.list.length };
}

(async () => {
  const report = { method: plan.method, sourceHash, study: {}, provider: {} };
  for (const scope of ['study', 'provider']) {
    for (const key of Object.keys(plan[scope])) report[scope][key] = await compare(key, scope);
    const rows = Object.values(report[scope]);
    console.log(scope, rows.length, 'changed', rows.filter(r => r.before.list.join() !== r.after.list.join()).length,
      'lost', rows.filter(r => r.lost.length).length, 'new weak', rows.filter(r => r.newWeak.length).length,
      'shorter', rows.filter(r => r.shorter).length);
    console.log('fill-only', rows.filter(r => r.added.length).length,
      'added', rows.flatMap(r => r.added).length, 'strong gains', rows.flatMap(r => r.filledGained).length,
      'new weak', rows.flatMap(r => r.filledNewWeak).length);
  }
  fs.writeFileSync(destination, JSON.stringify(report, null, 2), { flag: 'wx' });
})().catch(error => { console.error(error); process.exitCode = 1; });
