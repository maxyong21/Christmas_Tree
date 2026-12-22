// Captures screenshots + FPS/GPU readings of the running app in installed Chrome and Edge.
// Usage (dev server running):  node scripts/capture.mjs [baseUrl] [--headed] [--browsers=chrome,msedge]
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const args = process.argv.slice(2);
const baseUrl = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5173';
const headed = args.includes('--headed');
const browsers = (args.find((a) => a.startsWith('--browsers='))?.split('=')[1] ?? 'chrome,msedge').split(',');
const viewports = [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
];
const quality = args.find((a) => a.startsWith('--quality='))?.split('=')[1];
const query = quality ? `?stats&quality=${quality}` : '?stats';
const outDir = quality ? `docs/screenshots/quality-${quality}` : 'docs/screenshots';
await mkdir(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = [];

for (const channel of browsers) {
  const browser = await chromium.launch({
    channel,
    headless: !headed,
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader=false'],
  });
  for (const vp of viewports) {
    const tag = `${channel}-${vp.width}x${vp.height}`;
    const page = await browser.newPage({ viewport: vp, deviceScaleFactor: 1 });
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto(`${baseUrl}/${query}`, { waitUntil: 'networkidle' });
    await sleep(3400);
    if (vp.width === 1920) await page.screenshot({ path: `${outDir}/${tag}-1-welcome.png` });

    await page.getByRole('button', { name: 'ENTER EXPERIENCE' }).click();
    await page.waitForSelector('canvas');
    await sleep(2300);
    // Phase 4: the experience opens scattered — assemble the tree.
    await page.keyboard.press('r');
    await sleep(900);
    if (vp.width === 1920) await page.screenshot({ path: `${outDir}/${tag}-2-assembling.png` });
    await sleep(4700);
    await page.screenshot({ path: `${outDir}/${tag}-3-tree.png` });

    // Mouse rotation: drag horizontally across the canvas.
    const before = await page.evaluate(() => window.__AURORA__);
    await page.mouse.move(vp.width * 0.5, vp.height * 0.5);
    await page.mouse.down();
    for (let i = 1; i <= 20; i++) await page.mouse.move(vp.width * 0.5 + i * 18, vp.height * 0.5 - i * 4);
    await page.mouse.up();
    await sleep(1500);
    if (vp.width === 1920) await page.screenshot({ path: `${outDir}/${tag}-4-rotated.png` });

    // Zoom in with the wheel.
    await page.mouse.wheel(0, -600);
    await sleep(1500);
    if (vp.width === 1920) await page.screenshot({ path: `${outDir}/${tag}-5-zoomed.png` });

    // Double-click reset, then hide UI (screenshot mode).
    await page.mouse.dblclick(vp.width * 0.5, vp.height * 0.5);
    await sleep(2200);
    await page.keyboard.press('h');
    await sleep(3200);
    if (vp.width === 1920) await page.screenshot({ path: `${outDir}/${tag}-6-ui-hidden.png` });
    const hudOpacity = await page.$eval('[data-testid="hud"]', (el) => getComputedStyle(el).opacity);
    await page.keyboard.press('h');

    // Stable FPS window: let the 10 s rolling average fill.
    await sleep(8000);
    const stats = await page.evaluate(() => window.__AURORA__);
    report.push({ tag, before, stats, hudOpacityWhenHidden: hudOpacity, errors });
    console.log(tag, JSON.stringify(stats), 'hudHidden opacity=', hudOpacity, 'errors=', errors.length);
    await page.close();
  }
  await browser.close();
}

await writeFile(`${outDir}/capture-report.json`, JSON.stringify(report, null, 2));
