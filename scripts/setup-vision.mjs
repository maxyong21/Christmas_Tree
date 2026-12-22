// Prepares the hand-tracking assets so the app serves everything from its own origin.
//
//   node scripts/setup-vision.mjs            copy the MediaPipe WASM runtime + download the model if missing
//   node scripts/setup-vision.mjs --offline  copy the WASM runtime only; warn if the model is missing
//
// Assets:
//   public/mediapipe/wasm/*              from node_modules/@mediapipe/tasks-vision/wasm (Apache-2.0)
//   public/models/hand_landmarker.task   MediaPipe Hand Landmarker (float16, v1), Apache-2.0,
//                                        https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker
import { copyFile, mkdir, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const offline = process.argv.includes('--offline');

const WASM_SRC = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const WASM_DST = join(root, 'public', 'mediapipe', 'wasm');
const MODEL_DST = join(root, 'public', 'models', 'hand_landmarker.task');
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const exists = async (p) => {
  try {
    const s = await stat(p);
    return s.isDirectory() || s.size > 0;
  } catch {
    return false;
  }
};

async function copyWasm() {
  if (!(await exists(WASM_SRC))) {
    console.warn('[setup-vision] @mediapipe/tasks-vision is not installed — run npm install.');
    return;
  }
  await mkdir(WASM_DST, { recursive: true });
  // Only the classic (non-module) runtime is loaded by FilesetResolver.forVisionTasks(path).
  for (const file of (await readdir(WASM_SRC)).filter((f) => f.startsWith('vision_wasm_internal.'))) {
    const src = join(WASM_SRC, file);
    const dst = join(WASM_DST, file);
    const [a, b] = await Promise.all([stat(src), stat(dst).catch(() => null)]);
    if (b && b.size === a.size && b.mtimeMs >= a.mtimeMs) continue;
    await copyFile(src, dst);
    console.log(`[setup-vision] copied ${file}`);
  }
}

async function ensureModel() {
  if (await exists(MODEL_DST)) return;
  if (offline) {
    console.warn('[setup-vision] Hand model missing (public/models/hand_landmarker.task). Run: npm run setup:vision');
    return;
  }
  console.log(`[setup-vision] downloading hand model from ${MODEL_URL}`);
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`Model download failed: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await mkdir(dirname(MODEL_DST), { recursive: true });
  const tmp = `${MODEL_DST}.part`;
  await writeFile(tmp, buf);
  await rename(tmp, MODEL_DST);
  console.log(`[setup-vision] saved ${(buf.length / 1e6).toFixed(1)} MB → public/models/hand_landmarker.task`);
}

await copyWasm();
await ensureModel();
