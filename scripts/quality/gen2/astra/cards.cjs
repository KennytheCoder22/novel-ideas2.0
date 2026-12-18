// Run from the repository root. No synthetic hidden intents, outcomes or recommendations here.
'use strict';
const { fs, path, assert, cards, bands, convert, cardCategoryFromTags } = require('./load.cjs');
const panels = require('./panel.json');
const adaptive = require(path.resolve('screens/swipe/adaptiveCardQueue.ts'));
const canonical = t => t.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
const database = {};
for (const b of Object.keys(bands)) {
  const shelf = fs.readFileSync(path.join(__dirname,b+'.shelf'),'utf8').trim().split('\n').map(r=>canonical(r.split('|')[0]));
  const deck = cards(b);
  const panel = panels[b].map(i=>deck[i]);
  assert.equal(new Set(panel.map(c=>canonical(c.title))).size,24);
  assert(panel.every(c=>!shelf.includes(canonical(c.title))));
  const signals = convert(panel.map(card=>({ card,direction:'like' })));
  database[b] = signals.map((sig,i)=>({ medium:cardCategoryFromTags(panel[i]), index:panels[b][i], sig }));
}
if (require.main===module) {
  fs.writeFileSync(process.argv[2],JSON.stringify(database,null,2)+'\n',{flag:'wx'});
  for (const [b,db] of Object.entries(database)) console.log(b,db.map(({sig},i)=>(i%4===0?'| ':'')+sig.title).join(' ~ '));
}
module.exports = { database, adaptive, canonical };
