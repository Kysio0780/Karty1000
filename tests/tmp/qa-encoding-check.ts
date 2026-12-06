import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://127.0.0.1:4175/Karty1000/');
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('#player-name');
await page.fill('#player-name', 'EncodingCheck');
await page.locator('#player-name').press('Enter');
await page.waitForSelector('.human-seat');
const text = await page.evaluate(() => document.body.innerText);
const markers = ['Ĺ', 'Ä…', 'Ăł', 'Ĺ‚', 'Ä™', 'Ĺ›', 'ĹĽ'];
const found = markers.filter((m) => text.includes(m));
console.log('mojibake markers in DOM:', JSON.stringify(found));
for (const m of found) {
  const idx = text.indexOf(m);
  console.log(JSON.stringify(m), '->', JSON.stringify(text.substring(Math.max(0, idx - 30), idx + 30)));
}
console.log('has correct "Twój ruch":', text.includes('Twój ruch'));
console.log('human-seat text:', JSON.stringify(await page.locator('.human-seat').innerText()));
console.log('sidebar text:', JSON.stringify((await page.locator('.sidebar-nav').innerText()).slice(0, 300)));
await browser.close();
