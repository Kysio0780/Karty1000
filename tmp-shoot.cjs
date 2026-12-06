const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const REPO = "D:\\OpenCode projekty\\Gra1k";
const DEV = "http://localhost:5175/Karty1000/";
const PROD = "https://kysio0780.github.io/Karty1000/";
const ART = path.join(REPO, "artifacts");
fs.mkdirSync(ART, { recursive: true });

const SEEDS = {};
for (const f of fs.readdirSync(path.join(REPO, "tmp-seeds"))) {
  SEEDS[f.replace(".json", "")] = fs.readFileSync(path.join(REPO, "tmp-seeds", f), "utf8");
}
const PHASES = ["bidding", "talon", "exchange", "contract", "playing-pre", "trickEnd", "bomb"];

async function measure(page) {
  return page.evaluate(() => {
    const bb = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
        bottom: +r.bottom.toFixed(1), right: +r.right.toFixed(1),
        display: cs.display, order: cs.order,
      };
    };
    const overlap = (a, b) => {
      if (!a || !b) return null;
      const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x));
      const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
      return +(ox * oy).toFixed(0);
    };
    const vw = window.innerWidth, vh = window.innerHeight;
    const doc = document.documentElement;
    const dock = bb(".action-dock");
    const table = bb(".game-table");
    const hand = bb(".human-hand");
    const heading = bb(".play-column .section-heading");
    const trump = bb(".table-trump-status");
    const roundTarget = bb(".table-round-target");
    const seats = [".player-seat.top", ".player-seat.left", ".player-seat.right"].map(bb);
    const toolGroup = bb(".tool-group");
    // dock rows: count distinct child rows
    const dockChildren = [...document.querySelectorAll(".action-dock > *")]
      .map((el) => { const r = el.getBoundingClientRect(); return { y: +r.y.toFixed(0), h: +r.height.toFixed(0), w: +r.width.toFixed(0), cls: el.className }; })
      .filter((c) => c.w > 0 && c.h > 0);
    const rows = new Set(dockChildren.map((c) => c.y)).size;
    return {
      vw, vh,
      scrollX: doc.scrollWidth - vw, scrollY: doc.scrollHeight - vh,
      dock, table, hand, heading, trump, roundTarget, seats, toolGroup,
      dockRows: rows, dockChildren,
      overlaps: {
        dock_table: overlap(dock, table),
        dock_heading: overlap(dock, heading),
        dock_trump: overlap(dock, trump),
        dock_hand: overlap(dock, hand),
        dock_roundTarget: overlap(dock, roundTarget),
      },
    };
  });
}

async function shoot(browser, baseUrl, tag, viewports, withProdCompare) {
  const out = [];
  for (const [name, w, h] of viewports) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    for (const ph of PHASES) {
      await page.goto(baseUrl, { waitUntil: "networkidle" });
      await page.evaluate((s) => {
        localStorage.clear();
        localStorage.setItem("tysiac.table.v1", s);
        localStorage.setItem("tysiac.player-name.v1", JSON.stringify("Krzysztof"));
      }, SEEDS[ph]);
      await page.reload({ waitUntil: "networkidle" });
      await page.waitForTimeout(1100);
      const m = await measure(page);
      const shot = path.join(ART, `${tag}-${name}-${ph}.png`);
      await page.screenshot({ path: shot, fullPage: false });
      out.push({ viewport: name, phase: ph, ...m, shot: path.basename(shot) });
    }
    await ctx.close();
  }
  return out;
}

(async () => {
  const browser = await chromium.launch();
  const desktop = [["1440x900", 1440, 900], ["1280x800", 1280, 800], ["1024x768", 1024, 768]];
  const mobile = [["360x800", 360, 800], ["390x844", 390, 844], ["800x360", 800, 360]];

  const devDesktop = await shoot(browser, DEV, "dock-dev", desktop);
  const devMobile = await shoot(browser, DEV, "dock-dev", mobile);
  // production comparison (d0c06eb)
  const prodDesktop = await shoot(browser, PROD, "dock-prod", [["1440x900", 1440, 900]]);
  const prodMobile = await shoot(browser, PROD, "dock-prod", mobile);

  fs.writeFileSync(path.join(REPO, "tmp-results.json"), JSON.stringify({ devDesktop, devMobile, prodDesktop, prodMobile }, null, 1));
  await browser.close();
  console.log("done", devDesktop.length + devMobile.length + prodDesktop.length + prodMobile.length, "shots");
})().catch((e) => { console.error(e); process.exit(1); });
