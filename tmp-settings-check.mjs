import { chromium } from 'playwright';
import fs from 'fs';
const b = await chromium.launch();
const p = await (await b.newContext({ viewport:{width:1440,height:900} })).newPage();
await p.addInitScript(s => { localStorage.setItem('tysiac.table.v1', s); localStorage.setItem('tysiac.player-name.v1', '"Krzysztof"'); }, fs.readFileSync('tmp-states/contract.json','utf8'));
await p.goto('http://localhost:5173/', { waitUntil:'load' });
await p.waitForTimeout(1300);
const btn = p.getByText('Ustawienia', { exact:false }).first();
try { await btn.click({ timeout:4000 }); } catch(e) { console.log('err', e.message.slice(0,90)); }
await p.waitForTimeout(600);
const m = await p.evaluate(() => {
  const d = document.querySelector('.modal-backdrop');
  if (!d) return { none:true };
  const r = d.getBoundingClientRect();
  return { x:Math.round(r.x), y:Math.round(r.y), w:Math.round(r.width), h:Math.round(r.height), inVp: r.x>=0 && r.right<=innerWidth && r.y>=0 && r.bottom<=innerHeight };
});
console.log('settings modal:', JSON.stringify(m));
await p.screenshot({ path:'artifacts/dockdesk-modal-settings-1440x900.png' });
await b.close();
