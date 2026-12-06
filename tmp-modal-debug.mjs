import { chromium } from 'playwright';
import fs from 'fs';
const b = await chromium.launch();
const p = await (await b.newContext({ viewport:{width:1440,height:900} })).newPage();
await p.addInitScript(s => { localStorage.setItem('tysiac.table.v1', s); localStorage.setItem('tysiac.player-name.v1', '"Krzysztof"'); }, fs.readFileSync('tmp-states/playing.json','utf8'));
await p.goto('http://localhost:5173/', { waitUntil:'load' });
await p.waitForTimeout(1500);
console.log('modal before:', await p.evaluate(() => !!document.querySelector('.modal-backdrop')));
const btn = p.getByRole('button', { name:'Zostaję przy stoliku' });
console.log('btn count', await btn.count());
if (await btn.count()) { await btn.first().click({ timeout:5000 }).catch(e => console.log('click err', e.message.slice(0,120))); }
await p.waitForTimeout(800);
console.log('modal after:', await p.evaluate(() => !!document.querySelector('.modal-backdrop')));
console.log('name stored:', await p.evaluate(() => localStorage.getItem('tysiac.player-name.v1')));
await b.close();
