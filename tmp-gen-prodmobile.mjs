import fs from 'fs';
const src = fs.readFileSync('tmp-dockdesk-devonly.mjs', 'utf8');
const out = src
  .replace(/const URLS = \{[\s\S]*?\};/, "const URLS = { prod: 'https://kysio0780.github.io/Karty1000/' };")
  .replace(/const VIEWPORTS = \{[\s\S]*?\};/, '')
  .replace(/const VIEWPORTS = \[[\s\S]*?\];/, "const VIEWPORTS = [{name:'360x800',w:360,h:800},{name:'390x844',w:390,h:844},{name:'800x360',w:800,h:360}];")
  .replace("if (desktop || env === 'dev') {", 'if (false) {')
  .replace('tmp-dockdesk-results.json', 'tmp-dockdesk-prod-mobile.json');
fs.writeFileSync('tmp-dockdesk-prodmobile.mjs', out);
console.log('written');
