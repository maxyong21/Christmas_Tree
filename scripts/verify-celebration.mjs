// End-to-end check of the Phase 4 celebration in installed Chrome, driven by keyboard and HUD.
// Usage (dev or preview server running):
//   node scripts/verify-celebration.mjs [baseUrl] [--headed] [--channel=chrome|msedge] [--quality=...]
// Audio is checked by state and measured signal level; nobody has listened to it here.
// No webcam is involved: gesture → celebration is covered by unit tests with synthetic hand poses.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const args = process.argv.slice(2);
const opt = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const baseUrl = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5173';
const channel = opt('channel') ?? 'chrome';
const quality = opt('quality');
const outDir = quality ? `docs/screenshots/phase4/quality-${quality}` : 'docs/screenshots/phase4';
await mkdir(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

const browser = await chromium.launch({
  channel,
  headless: !args.includes('--headed'),
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
const external = [];
page.on('request', (r) => /^https?:/.test(r.url()) && !r.url().startsWith(new URL(baseUrl).origin) && external.push(r.url()));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));

const aurora = () => page.evaluate(() => window.__AURORA__);
const message = page.getByTestId('christmas-message');
const messageOpacity = () => page.locator('.christmas-word--left').evaluate((el) => Number(getComputedStyle(el).opacity));
/** window.__AURORA__ refreshes about once per second, so wait rather than sample. */
const waitFor = (fn, arg, timeout = 8000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const waitCount = (n) => waitFor((x) => window.__AURORA__?.celebrationCount === x, n);
const shot = (name) => page.screenshot({ path: `${outDir}/${name}.png` });

await page.goto(`${baseUrl}/?stats${quality ? `&quality=${quality}` : ''}`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'ENTER EXPERIENCE' }).click();
await page.waitForSelector('canvas');
await sleep(7000);

// 1. Initial state
let a = await aurora();
check('Opens dispersed', a?.particleState === 'DISPERSED');
check('No fireworks or message before assembly', a?.fireworkLaunches === 0 && a?.celebrationCount === 0 && (await messageOpacity()) === 0);
check('Sound unlocked by ENTER, files loaded', a?.audio.context === 'running' && a.audio.loaded === 8 && a.audio.failed.length === 0, JSON.stringify(a?.audio));
check('Silent while scattered', a?.audio.musicStarts === 0 && a.audio.rms === 0);
await shot('1-initial-dispersed');

// 2. Assembly → fireworks → message
const t0 = Date.now();
await page.keyboard.press('r');
await sleep(900);
await shot('2-assembling');
check('Build-up plays during assembly', await waitFor(() => window.__AURORA__?.audio.track === 'build', null, 2000));
check('Message hidden while assembling', (await message.getAttribute('data-visible')) === 'false');
const shown = await waitFor(() => document.querySelector('[data-testid=christmas-message]')?.dataset.visible === 'true');
check('Message revealed after assembly', shown, `${Date.now() - t0} ms after the key press`);
await sleep(1200);
await shot('3-fireworks');
await sleep(2500);
a = await aurora();
check('Celebration started once, fireworks running', a.celebrationCount === 1 && a.fireworkLaunches > 0 && a.fireworksActive, JSON.stringify({ count: a.celebrationCount, shells: a.fireworkLaunches, particles: a.fireworkParticles, fps: a.fps }));
check('Climax playing, in step with the celebration', a.audio.track === 'main' && a.audio.musicVoices === 1 && Math.abs(a.audio.position - a.celebrationElapsed) < 0.15, `music ${a.audio.position?.toFixed(2)} s, show ${a.celebrationElapsed.toFixed(2)} s`);
check('Audible signal measured', a.audio.rms > 0.01, `rms ${a.audio.rms.toFixed(3)}`);
check('Message fully visible', (await messageOpacity()) > 0.95);
await shot('4-merry-christmas');

// 3. Exactly once, even when the input repeats; message stays
for (let i = 0; i < 5; i++) {
  await page.keyboard.press('r');
  await sleep(300);
}
await sleep(6000);
a = await aurora();
check('Repeated assemble input does not retrigger', a.celebrationCount === 1, `count ${a.celebrationCount}`);
check('Music does not restart', a.audio.musicStarts === 2, `${a.audio.musicStarts} starts (build + main)`);
check('Message remains visible', (await messageOpacity()) > 0.95);

// 3b. Sound controls
const waitAudio = (fn) => waitFor(fn, null, 4000);
await page.getByTestId('sound-button').click();
await sleep(500);
await shot('7-sound-panel');
await page.getByTestId('mute-toggle').click();
check('Mute → measured silence, music still running', await waitAudio(() => window.__AURORA__.audio.rms < 1e-4 && window.__AURORA__.audio.track === 'main'));
await page.getByTestId('mute-toggle').click();
check('Unmute → sound returns', await waitAudio(() => window.__AURORA__.audio.rms > 0.003));
await page.getByTestId('music-toggle').click();
check('Pause', await waitAudio(() => window.__AURORA__.audio.track === null));
await page.getByTestId('music-toggle').click();
check('Resume', await waitAudio(() => window.__AURORA__.audio.track === 'main' && window.__AURORA__.audio.position > 5));
const box = await page.getByLabel('Music volume').boundingBox();
await page.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2);
const volume = await page.getByLabel('Music volume').inputValue();
check('Music slider moves and releases the keyboard', Math.abs(volume - 50) < 8 && (await page.evaluate(() => document.activeElement.tagName)) !== 'INPUT', `volume ${volume}`);
check('Effects volume unaffected', (await page.getByLabel('Effects volume').inputValue()) === '70');
await page.getByTestId('sfx-toggle').click();
check('Effects switch off', (await page.getByTestId('sfx-toggle').getAttribute('aria-checked')) === 'false');
await page.getByTestId('sfx-toggle').click();
await page.keyboard.press('Escape');
check('Panel closes with Escape', (await page.getByTestId('sound-panel').count()) === 0);

// 4. Repeat interaction, HUD buttons and Space
await page.getByTestId('particle-dispersed').click();
await sleep(2500);
check('Message fades out when dispersed', (await messageOpacity()) < 0.05);
check('Music fades out when dispersed', await waitAudio(() => window.__AURORA__.audio.musicVoices === 0));
await page.getByTestId('particle-tree').click();
check('Disperse → assemble celebrates again', await waitCount(2));
await sleep(5000);
await page.keyboard.press('Space');
check('Space explodes the tree', await waitFor(() => window.__AURORA__?.particleState === 'EXPLODED'));
await sleep(1800);
await shot('5-exploded');
await page.keyboard.press('r');
check('Explode → assemble celebrates again', await waitCount(3));
await sleep(4000);

// 5. Responsive layout: words stay inside the viewport and (wide) clear of the tree's centre line
for (const [w, h] of [[1920, 1080], [1366, 768], [1024, 768], [390, 844]]) {
  await page.setViewportSize({ width: w, height: h });
  await sleep(3500);
  const overflow = await page.locator('.christmas-word').evaluateAll((els) =>
    els.map((el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      const b = r.getBoundingClientRect();
      return { left: Math.round(b.left), right: Math.round(b.right), bottom: Math.round(b.bottom) };
    }),
  );
  check(`Message fits ${w}×${h}`, overflow.every((b) => b.left >= 0 && b.right <= w && b.bottom <= h), JSON.stringify(overflow));
  await shot(`6-message-${w}x${h}`);
}

// 6. The full ending: music and fireworks finish, the message stays, the scene keeps running
await page.setViewportSize({ width: 1600, height: 900 });
await page.getByTestId('particle-dispersed').click();
await sleep(3000);
await page.keyboard.press('r');
await waitCount(4);
check('Show ends with the music (about 76 s)', await waitFor(() => window.__AURORA__?.celebrationElapsed > 70 && window.__AURORA__.audio.track === null, null, 90000));
a = await aurora();
const launchesAtEnd = a.fireworkLaunches;
await sleep(6000);
a = await aurora();
check('Fireworks have finished', !a.fireworksActive && a.fireworkLaunches === launchesAtEnd);
check('Tree assembled, scene running, message still visible', a.particleState === 'TREE' && a.fps > 0 && (await messageOpacity()) > 0.95, `fps ${a.fps}`);
await shot('8-ending');

check('No external network requests', external.length === 0, external.join(', '));
check('No console errors', errors.length === 0, errors.slice(0, 5).join(' | '));

// 7. Autoplay refused and missing files: the visuals must not care
for (const [name, init, block] of [
  ['Autoplay blocked', () => { AudioContext.prototype.resume = () => new Promise(() => {}); Object.defineProperty(AudioContext.prototype, 'state', { get: () => 'suspended' }); }, false],
  ['Audio files missing', () => {}, true],
]) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const crashes = [];
  p.on('pageerror', (e) => crashes.push(String(e)));
  await p.addInitScript(init);
  if (block) await p.route('**/audio/**', (r) => r.fulfill({ status: 404, body: '' }));
  await p.goto(`${baseUrl}/?stats`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'ENTER EXPERIENCE' }).click();
  await p.waitForSelector('canvas');
  await sleep(5000);
  if (!block) check(`${name}: prompt shown`, await p.getByTestId('sound-prompt').isVisible());
  await p.keyboard.press('r');
  const ok = await p.waitForFunction(() => window.__AURORA__?.messageVisible && window.__AURORA__.fireworkLaunches > 2, null, { timeout: 12000 }).then(() => true, () => false);
  check(`${name}: celebration still plays, no errors`, ok && crashes.length === 0, crashes.join(' | '));
  await p.screenshot({ path: `${outDir}/9-${block ? 'audio-missing' : 'audio-blocked'}.png` });
  await p.close();
}
await browser.close();

await writeFile(`${outDir}/verify-report.json`, JSON.stringify({ channel, quality: quality ?? 'auto', baseUrl, date: new Date().toISOString(), results }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
