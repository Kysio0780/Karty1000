/** Szybki probe UI startowej (do dopracowania pełnego skryptu QA a1f5c1c). */
import { chromium } from "@playwright/test";

const APP_URL = "https://kysio0780.github.io/Karty1000/";

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  await page.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(2500);
  const text = await page.evaluate(() => document.body.innerText.slice(0, 800));
  console.log("BODY>>> " + text.replace(/\n/g, " | "));
  const btns = await page.evaluate(() => Array.from(document.querySelectorAll("button")).map((b) => b.getAttribute("aria-label") || b.textContent?.trim().slice(0, 40)).slice(0, 40));
  console.log("BUTTONS>>> " + JSON.stringify(btns));
  console.log("ERRORS>>> " + JSON.stringify(errors.slice(0, 10)));
  await browser.close();
}
main().catch((e) => { console.error("FATAL", String(e)); process.exit(1); });
