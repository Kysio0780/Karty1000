import { chromium } from 'playwright';
import fs from 'fs';
const b = await chromium.launch();
for (const ph of ['playing','bidding']) {
  const ctx = await b.newContext({ viewport:{width:1440,height:900} });
  const page = await ctx.newPage();
  await page.addInitScript(s => { localStorage.setItem('tysiac.table.v1', s); localStorage.setItem('tysiac.player-name.v1', '"Krzysztof"'); }, fs.readFileSync(`tmp-states/${ph}.json`,'utf8'));
  await page.goto('http://localhost:5173/', { waitUntil:'load' });
  await page.waitForTimeout(1500);
  const m = await page.evaluate(() => {
    const q = s => document.querySelector(s);
    const dock = q('.action-dock');
    const docks = document.querySelectorAll('.action-dock');
    const r = el => el ? (b => ({x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height)}))(el.getBoundingClientRect()) : null;
    const table = q('.game-table');
    return {
      dockCount: docks.length,
      dock: r(dock),
      table: r(table),
      dockParentClass: dock ? dock.parentElement.className : null,
      order: dock ? getComputedStyle(dock).order : null,
      phase: q('.game-table') ? (document.body.innerText.match(/Gram za \d+|Słowo przy stoliku|Twoja karta|Dobierz|DO UGRANIA[^\n]*/)||[''])[0] : '',
      tableH: table ? getComputedStyle(table).height : null,
    };
  });
  console.log(ph, JSON.stringify(m));
  await page.screenshot({ path: `artifacts/dockdesk-fresh-${ph}-1440x900.png` });
  await ctx.close();
}
await b.close();
