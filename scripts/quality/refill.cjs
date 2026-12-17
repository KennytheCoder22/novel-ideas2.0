const { fillVacancies } = require('./expansion-policy.cjs');

const normalize = text => (text || '').normalize('NFKD').toLowerCase()
  .replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function work(title, metadata) {
  const info = metadata(title) || {};
  const bare = title.replace(/\s*[\[(](?:paperback|hardcover|ebook|kindle|reprint|large print)(?: edition)?[\])]\s*$/i, '');
  const marker = /\s*\/\s*(?:#|(?:book|vol(?:ume)?\.?)\s*#?)\s*(\d+)\s*[/.:]?\s*$/i;
  return { title, base: normalize(bare.replace(marker, '')), number: bare.match(marker)?.[1],
    author: normalize(info.author || info.authors?.[0]), synopsis: normalize(info.description) };
}

function sameWork(a, b) {
  if (a.title === b.title) return true;
  if (!a.base || a.base !== b.base || (a.author && b.author && a.author !== b.author)) return false;
  if (a.number && b.number) return a.number === b.number;
  if (!a.number && !b.number) return true;
  // A bare title may be an unnumbered copy of a later volume. Require
  // independent corroboration before merging it with anything past book 1.
  return (a.number || b.number) === '1' ||
    (a.synopsis.length >= 60 && a.synopsis === b.synopsis);
}

function reserve(queue, protectedTitles, metadata, limit = 12) {
  const seen = protectedTitles.map(t => work(t, metadata));
  const titles = [], duplicates = [];
  for (const title of queue) {
    if (titles.length >= limit) break;
    const candidate = work(title, metadata);
    const match = seen.find(other => sameWork(other, candidate));
    if (match) {
      if (match.title !== title) duplicates.push([title, match.title]);
      continue;
    }
    seen.push(candidate);
    titles.push(title);
  }
  return { titles, duplicates };
}

// Re-run a joint slate, never splice together books from incompatible trials.
// Each pass consumes new reserve titles. Rejections never re-enter the queue.
async function refill(base, titles, evaluate) {
  let kept = [], best, cursor = 0;
  const rounds = [];
  do {
    const fresh = titles.slice(cursor, cursor + 3 - kept.length);
    cursor += fresh.length;
    const extra = [...kept, ...fresh];
    const trial = await evaluate(extra);
    const slate = fillVacancies(base, trial.list, new Set(trial.admitted));
    const accepted = slate.slice(base.length);
    const compatible = kept.every(t => accepted.includes(t));
    if (!best || (compatible && accepted.length > kept.length)) {
      best = { trial, extra };
      // Preserve earlier rounds' positions, including the top-five boundary.
      kept = [...kept, ...accepted.filter(t => !kept.includes(t))];
    }
    rounds.push({ fresh, kept, rejected: fresh.filter(t => !kept.includes(t)).map(title => ({
      title, stage: !trial.admitted.includes(title) ? 'source' :
        !Number.isFinite(trial.scores[title]) ? 'pre-score' :
        !trial.list.includes(title) ? 'selection' : 'protection',
    })) });
    // A full slate or a ranking conflict is not evidence of ineligibility.
    if (trial.list.length >= 10 || !compatible || !base.every(t => trial.list.includes(t))) break;
  } while (cursor < titles.length && kept.length < 3);
  return { ...best, rounds, kept };
}

module.exports = { reserve, refill };
