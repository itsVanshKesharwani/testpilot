/**
 * Regression check for the "Request failed (500)" bug.
 *
 * When the API process is down, Vite's proxy used to answer with an empty
 * 500 and the dashboard showed a useless "Request failed (500)". It must
 * now show an actionable message and recover by itself once the API is back.
 *
 * Requires the dev dashboard:  npm run dev:dashboard   (http://localhost:5173)
 *
 *   npx tsx scripts/ui-connection-check.ts down     # API must be stopped
 *   npx tsx scripts/ui-connection-check.ts up       # API must be running
 *   npx tsx scripts/ui-connection-check.ts recover  # API stopped: opens the
 *                                                   # page, starts the API and
 *                                                   # expects self-recovery
 */
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const BASE = "http://localhost:5173";
const ROOT = process.cwd();
const EXPECTED = process.argv[2];

async function main(): Promise<void> {
  if (EXPECTED !== "down" && EXPECTED !== "up" && EXPECTED !== "recover") {
    throw new Error("Usage: npx tsx scripts/ui-connection-check.ts <down|up|recover>");
  }

  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(BASE, { waitUntil: "domcontentloaded" });

  if (EXPECTED === "down") {
    await page.getByText(/Cannot reach the TestPilot API/i).first().waitFor({ timeout: 20000 });
    const text = (await page.locator("body").innerText()).replace(/\s+/g, " ");
    if (!/npm run dev/.test(text)) throw new Error("Banner does not say how to start the API.");
    if (/Request failed \(500\)/.test(text)) throw new Error("Old opaque 500 message is back.");
    console.log("  API down → banner explains the fix (npm run dev), no bare 500 ✅");
  } else if (EXPECTED === "recover") {
    // Page is open and broken; start the API underneath it - no reload.
    await page.getByText(/Cannot reach the TestPilot API/i).first().waitFor({ timeout: 20000 });
    console.log("  banner visible while the API is down");

    // `shell: true` is required on Windows to launch npm.cmd (Node throws
    // EINVAL for bare .cmd spawns).
    const child = spawn("npm run dev:api", { cwd: ROOT, detached: true, stdio: "ignore", shell: true });
    child.unref();

    // The store retries every 6s and must clear the banner by itself.
    await page.getByText(/Cannot reach the TestPilot API/i).first().waitFor({ state: "detached", timeout: 45000 });
    await page.getByText("From hypothesis to winner,").waitFor({ timeout: 20000 });
    console.log("  API started → dashboard self-healed with no reload ✅");
  } else {
    // Loaded with the API healthy: no banner, the app booted normally.
    await page.getByText("From hypothesis to winner,").waitFor({ timeout: 20000 });
    const text = (await page.locator("body").innerText()).replace(/\s+/g, " ");
    if (/Cannot reach the TestPilot API/i.test(text)) throw new Error("Stale API-down banner while API is healthy.");
    if (/Request failed \(500\)/.test(text)) throw new Error("Bare 500 error visible while API is healthy.");
    console.log("  API up → dashboard healthy, no error banner ✅");
  }

  await browser.close();
  if (errors.length) throw new Error(`page errors: ${errors.join(" | ")}`);
}

main().catch((err) => {
  console.error(String(err.message ?? err));
  process.exit(1);
});
