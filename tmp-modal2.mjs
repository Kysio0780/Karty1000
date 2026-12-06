import { chromium } from 'playwright';
import fs from 'fs';
const state = p => JSON.parse(fs.readFileSync(`tmp-states/${p}.json`, 'utf8'));
const browser = await chromium.launch();
const out = [];
for (const vp of [{ n: '1440x900', w: 1440, h: 900 }, { n: '360x800', w: 360, h: 800 }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
  const page = await ctx.newPage();
  // settings via gear icon (aria-label or title containing 'staw')
  await page.addInitScript(s => { localStorage.setItem('tysiac.table.v1', s); localStorage.setItem('tysiac.player-name.v1', '"Krzysztof"'); }, JSON.stringify(state('contract')));
  await page.goto('http://localhost:5173/', { waitUntil: 'load' });
  await page.waitForTimeout(1300);
  const opened = await page.evaluate(() => {
    const cands = [...document.querySelectorAll('button')].filter(b => {
      const t = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.textContent || '')).toLowerCase();
      return t.includes('ustaw') || t.includes('profil') || t.includes('settings');
    });
    if (cands.length) { cands[0].click(); return cands[0].getAttribute('aria-label') || cands[0].textContent || 'btn'; }
    return null;
  });
  await page.waitForTimeout(700);
  const m = await page.evaluate(() => {
    const panel = document.querySelector('.modal-card, .dialog-panel, .dialog, .settings-dialog, .modal > *');
    const el = panel || document.querySelector('[role="dialog"], .modal-backdrop');
    if (!el) return { none: true };
    const r = el.getBoundingClientRect();
    return { cls: el.className.slice(0, 60), rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }, inVp: r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight };
  });
  out.push(`${vp.n} settings(open=${JSON.stringify(opened)}): ${JSON.stringify(m)}`);
  await page.screenshot({ path: `artifacts/dockdesk-modal-settings2-${vp.n}.png` });
  await ctx.close();
}
console.log(out.join('\n'));
await browser.close();
