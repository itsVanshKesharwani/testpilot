/**
 * Visual smoke test: drive the built dashboard in real Chrome, walk the
 * lifecycle and capture screenshots + any console/page errors.
 * Run with the API up: npx tsx scripts/visual-check.ts
 */
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const BASE = "http://localhost:8787";
const OUT = "C:\\Users\\hp\\AppData\\Local\\Temp\\opencode\\testpilot-shots";

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });

  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

  async function shot(name: string): Promise<void> {
    await page.screenshot({ path: `${OUT}\\${name}.png`, fullPage: true });
    console.log(`  📸 ${name}.png`);
  }

  console.log("1. load dashboard");
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.getByText("From hypothesis to winner,").waitFor({ timeout: 15000 });
  await page.waitForTimeout(600);
  await shot("01-wizard");

  console.log("2. wizard → generate plan");
  // Wizard starts on round 1 with defaults; click through all four rounds.
  for (const label of ["Next: Pick a metric", "Next: Split the traffic", "Next: Review & ship"]) {
    await page.getByRole("button", { name: new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).click();
    await page.waitForTimeout(180);
  }
  await shot("02-review");
  await page.getByRole("button", { name: /Generate plan/ }).click();
  await page.getByText("approval token", { exact: false }).first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(600);
  await shot("03-approval");

  console.log("3. approve & apply");
  await page.getByRole("button", { name: /Approve & create in Flagsmith/ }).click();
  await page.getByRole("button", { name: "Start experiment", exact: true }).waitFor({ timeout: 20000 });
  await page.waitForTimeout(600);
  await shot("04-applied");

  console.log("4. start + traffic");
  await page.getByRole("button", { name: "Start experiment", exact: true }).click();
  await page.getByRole("button", { name: /Launch traffic/ }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: /Launch traffic/ }).click();
  await page.getByText(/chance to be best/i).first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(1500);
  await shot("05-results");

  console.log("5. other views");
  await page.getByRole("button", { name: "Experiments", exact: true }).first().click();
  await page.waitForTimeout(500);
  await shot("06-experiments");
  await page.getByRole("button", { name: "Activity", exact: true }).first().click();
  await page.waitForTimeout(500);
  await shot("07-activity");
  await page.getByRole("button", { name: "Integrations", exact: true }).first().click();
  await page.getByText("Instrument your app").waitFor({ timeout: 15000 });
  await page.waitForTimeout(600);
  await shot("08-integrations");

  console.log("6. mobile viewport");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Build", exact: true }).first().click();
  await page.waitForTimeout(500);
  await shot("09-mobile");

  await browser.close();

  if (errors.length) {
    console.error("\nBROWSER ERRORS:");
    for (const e of errors) console.error(`  ✖ ${e}`);
    process.exit(1);
  }
  console.log(`\nVISUAL CHECK PASSED ✅ — screenshots in ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
