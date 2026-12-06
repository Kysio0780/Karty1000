const fs = require('fs');
const s = fs.readFileSync('src/App.tsx', 'utf8');
const bad = ['\u0139\u201a','\u00c4\u2026','\u0102\u0142','\u00c4\u2122','\u0139\u015b','\u00c4\u2021','\u0139\u013d','\u0139\u015f','\u00e2\u20ac','\u00e2\u2039','\u00c2\u00b7','\u2122','\u201a','\u0102\u201c','\u0139\u0081','\u00c4\u0098'];
let total = 0;
for (const b of bad) {
  const n = s.split(b).length - 1;
  if (n) { console.log(JSON.stringify(b), n); total += n; }
}
console.log('total bad sequences:', total);
for (const t of ['Połączenie utracone', 'Twój stolik', 'Wszystkie karty na stole', 'Ile punktów', 'MAŁA PODPOWIEDŹ', 'STÓŁ DLA TROJGA', 'CZAS NA LICYTACJĘ']) {
  console.log(JSON.stringify(t), s.includes(t) ? 'OK' : 'MISSING');
}
