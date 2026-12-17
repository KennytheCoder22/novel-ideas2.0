// Only extend a slate if the engine accepted the entire original selection
// together with the additions. Preserve the engine's order among additions.
function fillVacancies(keyword, ranked, admittedExtras) {
  if (ranked.length <= keyword.length || !keyword.every(t => ranked.includes(t))) {
    return [...keyword];
  }
  const additions = [...new Set(ranked)].filter(t => admittedExtras.has(t) && !keyword.includes(t));
  return keyword.concat(additions.slice(0, ranked.length - keyword.length));
}

module.exports = { fillVacancies };
