/**
 * Synthetic MediaPipe-style hand landmarks for tests. A canonical right hand
 * (palm facing the camera, fingers up; wrist → middle knuckle = 1 unit) with a
 * curl amount per finger, then rotated / scaled / translated into normalised
 * image coordinates. Curling bends each finger towards the camera (−z), like a
 * real hand closing in front of a webcam.
 */
type V3 = [number, number, number];

export interface HandPose {
  /** 0 straight … 1 fully curled, for index, middle, ring, pinky. */
  curl: [number, number, number, number];
  /** 0 = thumb extended to the side, 1 = tucked across the palm. */
  thumbTuck: number;
  /** If set, the thumb tip is placed this far (palm units) from the index tip — a pinch. */
  pinchGap?: number;
}

export interface Placement {
  /** In-plane rotation (radians). */
  rotation?: number;
  /** Palm size in normalised image units. */
  scale?: number;
  /** Wrist position in normalised image coordinates. */
  x?: number;
  y?: number;
}

const MCP: V3[] = [
  [-0.3, -0.95, 0],
  [-0.05, -1.0, 0],
  [0.18, -0.95, 0],
  [0.38, -0.85, 0],
];
const SEGMENTS = [
  [0.45, 0.28, 0.22],
  [0.5, 0.3, 0.23],
  [0.46, 0.28, 0.22],
  [0.36, 0.22, 0.19],
];
/** Max bend (deg) at MCP, PIP, DIP when fully curled. */
const MAX_BEND = [80, 100, 70];

const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function finger(f: number, curl: number): V3[] {
  const base = MCP[f];
  const sx = base[0] * 0.3;
  const n = Math.hypot(sx, 1);
  const dx = sx / n;
  const dy = -1 / n;
  const pts: V3[] = [base];
  let p = base;
  let a = 0;
  for (let s = 0; s < 3; s++) {
    a += (curl * MAX_BEND[s] * Math.PI) / 180;
    const len = SEGMENTS[f][s];
    // Bend in the plane spanned by the finger direction and the camera axis.
    p = [p[0] + dx * Math.cos(a) * len, p[1] + dy * Math.cos(a) * len, p[2] - Math.sin(a) * len];
    pts.push(p);
  }
  return pts; // mcp, pip, dip, tip
}

export function makeHand(pose: HandPose, place: Placement = {}): Float32Array {
  const pts: V3[] = new Array(21);
  pts[0] = [0, 0, 0];
  const fingers = pose.curl.map((c, i) => finger(i, c));
  fingers.forEach((fp, i) => fp.forEach((p, j) => (pts[5 + i * 4 + j] = p)));

  const cmc: V3 = [-0.25, -0.25, 0];
  const extended: V3[] = [
    [-0.5, -0.45, 0],
    [-0.68, -0.62, 0],
    [-0.82, -0.78, 0],
  ];
  const tucked: V3[] = [
    [-0.35, -0.5, -0.1],
    [-0.2, -0.7, -0.2],
    [-0.05, -0.75, -0.25],
  ];
  pts[1] = cmc;
  for (let k = 0; k < 3; k++) pts[2 + k] = lerp3(extended[k], tucked[k], pose.thumbTuck);
  if (pose.pinchGap !== undefined) {
    const tip = pts[8];
    pts[4] = [tip[0] - pose.pinchGap, tip[1], tip[2]];
    pts[3] = lerp3(cmc, pts[4], 0.72);
    pts[2] = lerp3(cmc, pts[4], 0.4);
  }

  const { rotation = 0, scale = 0.18, x = 0.5, y = 0.75 } = place;
  const c = Math.cos(rotation);
  const s = Math.sin(rotation);
  const out = new Float32Array(63);
  pts.forEach((p, i) => {
    out[i * 3] = x + (c * p[0] - s * p[1]) * scale;
    out[i * 3 + 1] = y + (s * p[0] + c * p[1]) * scale;
    out[i * 3 + 2] = p[2] * scale;
  });
  return out;
}

export const POSES = {
  open: { curl: [0, 0, 0, 0], thumbTuck: 0 } as HandPose,
  fist: { curl: [1, 1, 1, 1], thumbTuck: 1 } as HandPose,
  /** Thumb and index touching, other fingers tucked. */
  pinch: { curl: [0.4, 0.9, 0.9, 0.9], thumbTuck: 0.5, pinchGap: 0.03 } as HandPose,
  /** "OK" sign: thumb and index touching, other fingers up. */
  okSign: { curl: [0.4, 0, 0, 0], thumbTuck: 0.5, pinchGap: 0.03 } as HandPose,
  /** Pinch opened up: thumb and index apart, other fingers tucked. */
  pinchWide: { curl: [0.15, 0.9, 0.9, 0.9], thumbTuck: 0, pinchGap: 0.9 } as HandPose,
  /** Relaxed half-open hand — should not be confidently anything. */
  relaxed: { curl: [0.45, 0.45, 0.45, 0.45], thumbTuck: 0.4 } as HandPose,
};
