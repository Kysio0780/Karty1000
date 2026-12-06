const fs = require('fs');
const path = require('path');
const markers = ['\u0102', '\u0139', '\u0104\u2026', '\u0139\u201a', '\u0104\u2122', '\u0139\u203a', '\u0139\u017d'];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p);
    else if (/\.(tsx?|css)$/.test(entry.name)) {
      const s = fs.readFileSync(p, 'utf8');
      let n = 0;
      for (const m of markers) n += s.split(m).length - 1;
      if (n > 0) console.log(p, n);
    }
  }
}
walk('src');
