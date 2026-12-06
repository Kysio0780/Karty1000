import { chromium } from 'playwright';
import fs from 'fs';

const PHASES = ['bidding','talon','exchange','contract','playing','trickEnd'];
const VIEWPORTS = [
  { name:'1440x900', w:1440, h:900 },
  { name:'1280x800', w:1280, h:800 },
  { name:'1024x768', w:1024, h:768 },
  { name:'360x800', w:360, h:800 },
  { name:'390x844', w:390, h:844 },
  { name:'800x360', w:800, h:360 },
];
const URLS = {
  dev: 'http://localhost:5173/',
  prod: 'https://kysio0780.github.io/Karty1000/',
};

const state = p => JSON.parse(fs.readFileSync(`tmp-states/${p}.json`,'utf8'));

const MEASURE = () => {
  const r = el => { if(!el) return null; const b = el.getBoundingClientRect(); return {x:Math.round(b.x*10)/10,y:Math.round(b.y*10)/10,w:Math.round(b.width*10)/10,h:Math.round(b.height*10)/10,bottom:Math.round(b.bottom*10)/10,right:Math.round(b.right*10)/10}; };
  const inter = (a,b) => a&&b ? Math.round(Math.max(0, Math.min(a.right,b.right)-Math.max(a.x,b.x)) * Math.max(0, Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y))) : 0;
  const q = s => document.querySelector(s);
  const dock = q('.action-dock'), table = q('.game-table'), trump = q('.table-trump-status');
  const heading = q('.play-column > .section-heading'), hand = q('.human-hand');
  const seat = q('.player-seat'), rt = q('.table-round-target');
  const out = {
    scrollX: document.documentElement.scrollWidth - window.innerWidth,
    dock: r(dock), table: r(table), trump: r(trump), heading: r(heading),
    hand: r(hand), seat: r(seat), roundTarget: r(rt),
    tableH: table ? getComputedStyle(table).height : null,
  };
  out.coll = {
    dockTable: inter(out.dock,out.table),
    dockTrump: inter(out.dock,out.trump),
    dockHeading: inter(out.dock,out.heading),
    dockHand: inter(out.dock,out.hand),
    dockSeat: inter(out.dock,out.seat),
    dockRT: inter(out.dock,out.roundTarget),
  };
  out.dockAbove = out.dock && out.table ? out.dock.bottom <= out.table.y + 1 : null;
  out.dockVis = out.dock ? (out.dock.y>=0 && out.dock.bottom<=innerHeight && out.dock.x>=0 && out.dock.right<=innerWidth) : null;
  if (dock) {
    const b = dock.getBoundingClientRect();
    const pts = [[b.x+b.width/2,b.y+b.height/2],[b.x+2,b.y+b.height/2],[b.right-2,b.y+b.height/2],[b.x+b.width/2,b.y+2],[b.x+b.width/2,b.bottom-2]];
    out.hit = pts.map(([x,y]) => { const el = document.elementFromPoint(x,y); if(!el) return 'none'; if(el.closest('.action-dock')) return 'dock'; const c = typeof el.className==='string'? el.className.split(' ')[0] : el.tagName; return c; });
  }
  const dockCS = dock ? getComputedStyle(dock) : null;
  out.dockStyle = dockCS ? { bg: dockCS.backgroundColor, border: dockCS.borderTopColor, radius: dockCS.borderRadius } : null;
  return out;
};

const browser = await chromium.launch();
const results = [];
const shots = [];

for (const [env, url] of Object.entries(URLS)) {
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
    const page = await ctx.newPage();
    for (const ph of PHASES) {
      await page.addInitScript(s => { try { localStorage.setItem('tysiac.table.v1', s); localStorage.setItem('tysiac.player-name.v1', '"Krzysztof"'); } catch(e){} }, JSON.stringify(state(ph)));
      try {
        await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 });
      } catch (e) {
        await page.goto(url, { waitUntil: 'load', timeout: 45000 });
      }
      await page.waitForTimeout(1400);
      let m = null, err = null;
      try { m = await page.evaluate(MEASURE); } catch(e){ err = e.message.slice(0,120); }
      results.push({ env, vp: vp.name, phase: ph, err, m });
      const desktop = vp.w >= 941;
      if (desktop || env === 'dev') {
        const f = `artifacts/dockdesk-${vp.name}-${ph}-${env}.png`;
        await page.screenshot({ path: f, fullPage: false });
        shots.push(f);
      }
      // settings dialog (modal) check: open via settings toggle if available
      if (ph === 'contract' && desktop) {
        const btn = page.locator('.tool-group button, .bare-icon').first();
        try {
          const dialog = page.locator('[role="dialog"], .dialog-overlay, .modal-overlay');
          const cnt = await dialog.count();
          results.push({ env, vp: vp.name, phase: ph+':dialog-static', dialogsOpen: cnt });
        } catch(e){}
      }
    }
    await ctx.close();
  }
}

fs.writeFileSync('tmp-dockdesk-results.json', JSON.stringify(results, null, 1));
console.log('done', results.length, 'measurements,', shots.length, 'screenshots');
await browser.close();
