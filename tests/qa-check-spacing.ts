import { chromium } from "@playwright/test";

const URL = "http://localhost:5173";

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  
  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(500);
  
  const dialog = page.getByRole("dialog", { name: /Nowe karty/i });
  if (await dialog.isVisible({ timeout: 2000 })) {
    await page.fill("#player-name", "TestGracz");
    await dialog.getByRole("button", { name: "Nowa gra", exact: true }).click();
    await page.waitForTimeout(500);
  }
  
  const humanSeat = await page.locator(".human-seat").textContent();
  console.log("Human seat raw:", JSON.stringify(humanSeat));
  console.log("Has space between name and status:", humanSeat?.includes("TestGracz Twój") || humanSeat?.includes("TestGracz  Twój"));
  
  const scoreName = await page.evaluate(() => {
    const row = document.querySelector(".score-row.your-score .score-name");
    return row?.textContent?.trim();
  });
  console.log("Score name:", JSON.stringify(scoreName));
  
  const aiSeats = await page.evaluate(() => {
    const seats = document.querySelectorAll(".player-seat .player-name strong");
    return Array.from(seats).map(el => el.textContent?.trim());
  });
  console.log("AI seats:", aiSeats);
  
  await browser.close();
}

main();