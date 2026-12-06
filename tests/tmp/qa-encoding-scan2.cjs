const fs = require('fs');
const s = fs.readFileSync('src/App.tsx', 'utf8');
const bad = (s.match(/[\u0102\u0139]/g) || []).length;
console.log('U+0102/U+0139 count (mojibake markers):', bad);
console.log('Twój count:', (s.match(/Twój/g) || []).length);
console.log('Połączenie utracone count:', (s.match(/Połączenie utracone/g) || []).length);
console.log('Skopiuj kod odpowiedzi count:', (s.match(/Skopiuj kod odpowiedzi/g) || []).length);
