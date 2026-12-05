// Screenshots a page of the running app: node scripts/shoot.ts <url> <file.png>
import { chromium } from "@playwright/test";

const [url, file] = process.argv.slice(2);
if (!url || !file) throw new Error("usage: node scripts/shoot.ts <url> <file.png>");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.screenshot({ path: file, fullPage: true });
  console.log(`saved ${file}`);
} finally {
  await browser.close();
}
