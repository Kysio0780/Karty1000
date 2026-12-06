import { chromium } from 'playwright';
import fs from 'fs';
const state = p => JSON.parse(fs.readFileSync(`tmp-states/${p}.json`,'utf8'));
const browser = await chromium.launch();
const out = [];
for (const vp of [{n:'1440x900',w:1440,h:900},{n:'360x800',w:360,h:800}]) {
  const ctx = await browser.newContext({ viewport:{width:vp.w,height:vp.h} });
  const page = await ctx.newPage();
  for (const [label, phase, btnName] of [['bomb','playing','Bomba'],['settings','contract','Ustawienia']]) {
    await page.addInitScript(s => { localStorage.setItem('tysiac.table.v1', s); localStorage.setItem('tysiac.player-name.v1', '"Krzysztof"'); }, JSON.stringify(state(phase)));
    await page.goto('http://localhost:5173/', { waitUntil:'load' });
    await page.waitForTimeout(1300);
    const btn = page.getByRole('button', { name: btnName, exact: false }).first();
    try { await btn.click({ timeout: 4000 }); } catch(e) { out.push(`${vp.n} ${label}: BUTTON NOT FOUND/CLICKED`); continue; }
    await page.waitForTimeout(700);
    const m = await page.evaluate(() => {
      const dlg = document.querySelector('.modal-backdrop') || document.querySelector('[role="dialog"]');
      if (!dlg) return { none: true };
      const r = dlg.getBoundingClientRect();
      const above = getComputedStyle(dlg).zIndex;
      const inVp = r.x>=0 && r.y>=0 && r.right<=innerWidth && r.bottom<=innerHeight;
      const visible = r.width>0 && r.height>0;
      return { rect:{x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)}, inVp, visible, z: above };
    });
    out.push(`${vp.n} ${label}: ${JSON.stringify(m)}`);
    await page.screenshot({ path: `artifacts/dockdesk-modal-${label}-${vp.n}.png` });
  }
  await ctx.close();
}
console.log(out.join('\n'));
await browser.close();
