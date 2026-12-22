// End-to-end check of Phase 2 (particle states) and Phase 3 (camera pipeline) in installed Chrome.
// Usage (dev or preview server running):
//   node scripts/verify-camera.mjs [baseUrl] [--headed] [--channel=chrome|msedge] [--quality=low|medium|high|ultra] [--out=dir]
//
// Uses Chrome's fake webcam fed from a generated synthetic clip, so the real webcam is
// never opened. The clip contains no hand, so this verifies the camera, model loading,
// status UI, cleanup and privacy — NOT gesture recognition on a real hand.
// (Chrome 158's built-in fake device ends its track after ~1 s; a looping file does not.)
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const baseUrl = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5173';
const headed = args.includes('--headed');
const channel = args.find((a) => a.startsWith('--channel='))?.split('=')[1] ?? 'chrome';
const quality = args.find((a) => a.startsWith('--quality='))?.split('=')[1];
const query = quality ? `?stats&quality=${quality}` : '?stats';
const outDir = args.find((a) => a.startsWith('--out='))?.slice(6) ?? (quality ? `docs/screenshots/phase2-3/quality-${quality}` : 'docs/screenshots/phase2-3');
await mkdir(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const origin = new URL(baseUrl).origin;
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

/** Records every MediaStream the page obtains, so cleanup can be verified. */
const trackStreams = () => {
  window.__streams = [];
  const md = navigator.mediaDevices;
  if (!md) return;
  const orig = md.getUserMedia.bind(md);
  md.getUserMedia = async (c) => {
    const s = await orig(c);
    window.__streams.push(s);
    return s;
  };
};

/** Writes a 1 s looping 320×240 Y4M clip (moving gradient) used as the fake camera. */
async function writeFakeClip() {
  const W = 320;
  const H = 240;
  const parts = [Buffer.from(`YUV4MPEG2 W${W} H${H} F30:1 Ip A1:1 C420jpeg\n`)];
  for (let f = 0; f < 30; f++) {
    parts.push(Buffer.from('FRAME\n'));
    const y = Buffer.alloc(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) y[j * W + i] = 40 + ((i + j + f * 6) % 160);
    parts.push(y, Buffer.alloc((W / 2) * (H / 2), 110), Buffer.alloc((W / 2) * (H / 2), 150));
  }
  const file = join(tmpdir(), 'aurora-fake-camera.y4m');
  await writeFile(file, Buffer.concat(parts));
  return file;
}
const fakeClip = await writeFakeClip();

const baseArgs = [
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  '--use-angle=d3d11',
  '--use-fake-device-for-media-stream',
  `--use-file-for-fake-video-capture=${fakeClip}`,
];

async function openExperience(browser, { initScript } = {}) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const external = [];
  const consoleErrors = [];
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u);
  });
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  await page.addInitScript(trackStreams);
  if (initScript) await page.addInitScript(initScript);
  await page.goto(`${baseUrl}/${query}`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'ENTER EXPERIENCE' }).click();
  await page.waitForSelector('canvas');
  await sleep(7000); // entrance animation
  return { context, page, external, consoleErrors };
}

const aurora = (page) => page.evaluate(() => window.__AURORA__);
const statusText = (page) => page.getByTestId('camera-status').innerText().catch(() => '');
const streamsLive = (page) =>
  page.evaluate(() => window.__streams.flatMap((s) => s.getTracks().map((t) => t.readyState)));

// ───────────────────────────── A: camera granted (fake device) ─────────────────────────────
{
  const browser = await chromium.launch({ channel, headless: !headed, args: [...baseArgs, '--use-fake-ui-for-media-stream'] });
  const { context, page, external, consoleErrors } = await openExperience(browser);

  // Phase 2 — keyboard
  const fps = {};
  // Phase 4: the experience opens scattered, so assemble the tree first.
  check('Opens in the DISPERSED state', (await aurora(page))?.particleState === 'DISPERSED');
  await page.keyboard.press('r');
  await sleep(4500);
  await page.screenshot({ path: `${outDir}/1-tree.png` });
  fps.tree = (await aurora(page))?.fps;
  await page.keyboard.press('Space');
  await sleep(3200);
  check('Space → EXPLODED', (await aurora(page))?.particleState === 'EXPLODED');
  fps.exploded = (await aurora(page))?.fps;
  await page.screenshot({ path: `${outDir}/2-exploded.png` });
  await page.keyboard.press('Space');
  await sleep(3500);
  check('Space → DISPERSED', (await aurora(page))?.particleState === 'DISPERSED');
  fps.dispersed = (await aurora(page))?.fps;
  await page.screenshot({ path: `${outDir}/3-dispersed.png` });
  await page.keyboard.press('r');
  await sleep(1200);
  await page.screenshot({ path: `${outDir}/4-reassembling.png` });
  await sleep(3000);
  check('R → TREE', (await aurora(page))?.particleState === 'TREE');
  await page.screenshot({ path: `${outDir}/5-reassembled.png` });

  // Phase 2 — HUD buttons (mouse fallback)
  // window.__AURORA__ refreshes about once per second, so wait for the state rather than sampling.
  const waitState = (s) =>
    page.waitForFunction((x) => window.__AURORA__?.particleState === x, s, { timeout: 4000 }).then(() => true, () => false);
  await page.getByTestId('particle-exploded').click();
  check('Explode button', await waitState('EXPLODED'));
  await page.getByTestId('particle-dispersed').click();
  check('Disperse button', await waitState('DISPERSED'));
  await page.getByTestId('particle-tree').click();
  check('Assemble button', await waitState('TREE'));
  await sleep(3500);
  check('FPS readings (tree / exploded / dispersed)', fps.tree > 0, JSON.stringify(fps));

  // Phase 3 — start hand control
  await page.getByRole('button', { name: /hand/i, pressed: false }).click();
  const t0 = Date.now();
  let status = '';
  while (Date.now() - t0 < 45000) {
    status = await statusText(page);
    if (/Show your hand|Hand tracked|denied|error|unavailable|No camera/i.test(status)) break;
    await sleep(250);
  }
  check('Camera + local model start → running', /Show your hand|Hand tracked/.test(status), `${status} after ${Date.now() - t0} ms`);
  check(
    'Status exposed to app',
    await page.waitForFunction(() => window.__AURORA__?.cameraStatus === 'running', null, { timeout: 4000 }).then(() => true, () => false),
  );
  const live = await streamsLive(page);
  check('Webcam stream live while tracking', live.length > 0 && live.every((s) => s === 'live'), JSON.stringify(live));
  await sleep(2500);
  check('Gesture label shown', (await page.getByTestId('gesture-label').innerText()).length > 0, await page.getByTestId('gesture-label').innerText());
  check('Preview canvas visible', await page.getByTestId('hand-preview').isVisible());
  await page.screenshot({ path: `${outDir}/6-hand-mode-running.png` });
  // Model start-up causes a one-off ~1 s hitch (WASM compile); sample steady state after it.
  fps.tracking = [];
  for (let i = 0; i < 4; i++) {
    await sleep(1000);
    fps.tracking.push((await aurora(page))?.fps);
  }
  check('FPS while tracking (steady state)', Math.min(...fps.tracking.slice(1)) > 0, `${fps.tracking.join(', ')} fps`);

  // Stop camera button
  await page.getByTestId('stop-camera').click();
  await sleep(800);
  const afterStop = await streamsLive(page);
  check('Stop camera → every track ended', afterStop.length > 0 && afterStop.every((s) => s === 'ended'), JSON.stringify(afterStop));
  check('Hidden video element removed', (await page.locator('video').count()) === 0);
  check(
    'Status after stop',
    await page.waitForFunction(() => window.__AURORA__?.cameraStatus === 'stopped', null, { timeout: 4000 }).then(() => true, () => false),
  );

  // Restart, then toggle off with C
  await page.keyboard.press('c');
  await page.waitForFunction(() => window.__AURORA__?.cameraStatus === 'running', null, { timeout: 45000 }).catch(() => {});
  await sleep(1500);
  await page.keyboard.press('c');
  await sleep(800);
  const afterC = await streamsLive(page);
  check('C toggles camera off and releases it', afterC.every((s) => s === 'ended'), JSON.stringify(afterC));

  // Mouse orbit still works after hand mode (measured on the camera, not on pixels:
  // the scene animates continuously, so screenshots always differ).
  await sleep(1200);
  const cam0 = await aurora(page);
  await page.mouse.move(800, 450);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) await page.mouse.move(800 + i * 18, 450 - i * 3);
  await page.mouse.up();
  await sleep(1500);
  const cam1 = await aurora(page);
  const turned = Math.abs(cam1.cameraAzimuth - cam0.cameraAzimuth);
  check('Mouse orbit still rotates the camera', turned > 0.2, `azimuth Δ ${turned.toFixed(2)} rad`);

  // Phase 1 regressions: zoom, double-click reset, hide/show UI.
  await page.mouse.wheel(0, -600);
  await sleep(1500);
  const cam2 = await aurora(page);
  check('Wheel zoom still moves the camera in', cam2.cameraDistance < cam1.cameraDistance - 0.5, `${cam1.cameraDistance.toFixed(2)} → ${cam2.cameraDistance.toFixed(2)}`);
  await page.mouse.dblclick(800, 450);
  await sleep(2600);
  const cam3 = await aurora(page);
  check(
    'Double-click still resets the camera',
    Math.abs(cam3.cameraDistance - cam0.cameraDistance) < 0.3 && Math.abs(cam3.cameraAzimuth) < 0.05,
    `distance ${cam3.cameraDistance.toFixed(2)}, azimuth ${cam3.cameraAzimuth.toFixed(3)}`,
  );
  await page.keyboard.press('h');
  await sleep(1000);
  const hiddenOpacity = await page.getByTestId('hud').evaluate((el) => getComputedStyle(el).opacity);
  await page.keyboard.press('h');
  await sleep(1000);
  const shownOpacity = await page.getByTestId('hud').evaluate((el) => getComputedStyle(el).opacity);
  check('H hides and shows the UI (incl. new panels)', hiddenOpacity === '0' && shownOpacity === '1', `${hiddenOpacity} → ${shownOpacity}`);

  check('No external network requests', external.length === 0, external.join(', '));
  const unexpected = consoleErrors.filter((e) => !/odml\.pa\.googleapis\.com|Content Security Policy/i.test(e));
  check('No unexpected console errors', unexpected.length === 0, unexpected.slice(0, 5).join(' | '));
  const cspBlocks = consoleErrors.filter((e) => /odml\.pa\.googleapis\.com/.test(e)).length;
  console.log(`info  MediaPipe usage-metrics calls blocked by CSP: ${cspBlocks}`);
  await context.close();
  await browser.close();
}

// ───────────────────────────── B: permission denied ─────────────────────────────
{
  const browser = await chromium.launch({ channel, headless: !headed, args: [...baseArgs, '--deny-permission-prompts'] });
  const { context, page } = await openExperience(browser);
  await page.getByRole('button', { name: /hand/i, pressed: false }).click();
  await page.waitForFunction(() => /denied|error|unavailable/i.test(document.querySelector('[data-testid=camera-status]')?.textContent ?? ''), null, { timeout: 20000 }).catch(() => {});
  const status = await statusText(page);
  check('Denied permission → clear status', /Permission denied/.test(status), status);
  check('Retry button offered', await page.getByRole('button', { name: /retry/i }).isVisible());
  await page.screenshot({ path: `${outDir}/7-permission-denied.png` });
  await page.getByRole('button', { name: /mouse/i, pressed: false }).click();
  await page.keyboard.press('Space'); // DISPERSED → TREE
  const ok = await page.waitForFunction(() => window.__AURORA__?.particleState === 'TREE', null, { timeout: 4000 }).then(() => true, () => false);
  check('Mouse/keyboard still work after denial', ok);
  await context.close();
  await browser.close();
}

// ───────────────────────────── C: no webcam ─────────────────────────────
{
  const browser = await chromium.launch({ channel, headless: !headed, args: baseArgs });
  const { context, page } = await openExperience(browser, {
    initScript: () => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Requested device not found', 'NotFoundError'));
    },
  });
  await page.getByRole('button', { name: /hand/i, pressed: false }).click();
  await sleep(1500);
  const status = await statusText(page);
  check('Missing webcam → clear status', /No camera found/.test(status), status);
  await page.screenshot({ path: `${outDir}/8-no-camera.png` });
  await context.close();
  await browser.close();
}

await writeFile(`${outDir}/verify-report.json`, JSON.stringify({ channel, quality: quality ?? 'auto', baseUrl, date: new Date().toISOString(), results }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
