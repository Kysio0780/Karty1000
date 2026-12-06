const fs = require('fs');
const s = fs.readFileSync('src/App.tsx', 'utf8');
const lines = s.split(/\r?\n/);
const marker = /[\u0102\u0139\u0104\u013d\u0179\u2039\u017d\u201a\u201e\u2026\u2122\u0161\u203a]/;
let hits = [];
lines.forEach((l, i) => { if (marker.test(l)) hits.push([i + 1, l.trim()]); });
console.log('lines with mojibake:', hits.length);
for (const [n, l] of hits.slice(0, 12)) console.log(n + ': ' + l);
console.log('--- specific strings ---');
for (const t of ['Skopiuj odpowied', 'Przetw', 'Utw', 'Do', 'salonika', 'skopiowania', 'odpowiedzi', 'Po', 'czenie utracone']) {
  const re = new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
  const m = s.match(re);
  console.log(JSON.stringify(t), 'occurrences:', m ? m.length : 0);
}
const sample = s.match(/Skopiuj[^"']{0,25}/g);
console.log('Skopiuj samples:', JSON.stringify(sample));
