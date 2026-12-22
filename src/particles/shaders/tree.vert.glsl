// AURORA — tree particle vertex shader.
// All motion is computed on the GPU from static attributes + a few uniforms.
uniform float uTime;
uniform float uPixelRatio;
uniform float uSize;
uniform float uReveal;   // 0 → 1 entrance assembly
uniform float uBaseY;
uniform float uHeight;
// Phase 2 — interactive particle engine (weights eased on the CPU by ParticleEngine).
uniform float uExplode;   // 0 tree → 1 exploded
uniform float uDisperse;  // 0 tree → 1 dispersed
uniform float uIntensity; // 0..1 strength of the active effect

attribute vec3 aColor;
attribute float aSize;
attribute float aSeed;
attribute float aKind;   // 0 needle, 1 highlight, 2 light, 3 sparkle, 4 ground
attribute vec3 aExplode; // explosion offset from the tree position
attribute vec3 aDrift;   // free-floating home position for the dispersed state

varying vec3 vColor;
varying float vAlpha;
varying float vCore;

// Per-particle staggered progress: w = 0 → 0 and w = 1 → 1 exactly, but each
// particle starts a little later than the last, so motion ripples through the tree.
float staggered(float w, float s) {
  float k = 0.4;
  float x = clamp((w - s * k) / (1.0 - k), 0.0, 1.0);
  return x * x * (3.0 - 2.0 * x);
}

vec2 rotate2(vec2 v, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}

void main() {
  vec3 p = position;
  float h = clamp((p.y - uBaseY) / uHeight, 0.0, 1.0);
  float phase = aSeed * 6.28318;
  bool isGround = aKind > 3.5;

  // Breathing: a slow radial swell that travels up the tree.
  if (!isGround) {
    float breath = sin(uTime * 0.85 - h * 2.6) * 0.016;
    p.xz *= 1.0 + breath;
    // Branch sway grows towards the outside of the tree.
    float sway = length(p.xz) * 0.012;
    p += vec3(
      sin(uTime * 0.71 + phase),
      sin(uTime * 0.53 + phase * 1.7) * 0.6,
      cos(uTime * 0.61 + phase * 1.3)
    ) * (0.01 + sway);
  }

  // Entrance: particles rise and gather into place from the ground up.
  float rv = clamp((uReveal * 1.65 - h - aSeed * 0.3) / 0.35, 0.0, 1.0);
  rv = rv * rv * (3.0 - 2.0 * rv);
  p.y -= (1.0 - rv) * 0.9;
  p.xz *= mix(1.6, 1.0, rv);

  // ── Interactive scatter (Phase 2). With both weights at 0 this block is a no-op,
  //    so the assembled tree is exactly the Phase 1 tree.
  float eL = 0.0;
  float dL = 0.0;
  if (uExplode > 0.0001 || uDisperse > 0.0001) {
    float radial = clamp(length(position.xz) / 2.6, 0.0, 1.0);
    // Explosion ripples from the core outward; reassembly settles the outside first.
    eL = staggered(uExplode, fract(aSeed * 1.37) * 0.55 + (1.0 - radial) * 0.45);
    dL = staggered(uDisperse, fract(aSeed * 2.11) * 0.7 + h * 0.3);

    // Explosion: travel along the precomputed offset with a gentle spiral and a slow float.
    vec3 off = aExplode * mix(0.35, 1.0, uIntensity);
    off.xz = rotate2(off.xz, eL * (0.35 + aSeed * 0.5));
    vec3 hover = vec3(
      sin(uTime * 0.37 + phase),
      sin(uTime * 0.29 + phase * 1.9),
      cos(uTime * 0.33 + phase * 1.4)
    ) * 0.18;
    vec3 pe = p + (off + hover) * eL;

    // Dispersion: a slow orbit around the tree plus layered low-frequency flow —
    // smooth, coherent drift instead of jitter.
    vec3 q = aDrift;
    float spread = mix(0.55, 1.0, uIntensity);
    q.xz *= spread;
    q.y = mix(position.y, q.y, spread);
    // Galaxy-like orbit: inner particles circle faster than outer ones.
    q.xz = rotate2(q.xz, uTime * (0.2 + aSeed * 0.08) / sqrt(max(length(q.xz), 1.0)));
    q += vec3(
      sin(uTime * 0.23 + q.y * 0.35 + phase),
      sin(uTime * 0.19 + q.x * 0.27 + phase * 1.3) * 0.7,
      cos(uTime * 0.21 + q.z * 0.31 + phase * 0.7)
    ) * 0.55;

    p = mix(pe, q, dL);
  }
  float scatter = max(eL, dL);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  // Twinkle for lights (soft pulse) and sparkles (sharp glints).
  float twinkle = 1.0;
  float sizeMul = 1.0;
  if (aKind > 2.5 && aKind < 3.5) {
    float s = sin(uTime * (1.6 + aSeed * 2.4) + phase * 3.0) * 0.5 + 0.5;
    twinkle = pow(s, 8.0) * 2.4 + 0.12;
    sizeMul = 0.7 + 0.7 * pow(s, 8.0);
  } else if (aKind > 1.5 && aKind < 2.5) {
    float s = sin(uTime * (0.7 + aSeed * 0.9) + phase * 2.0) * 0.5 + 0.5;
    twinkle = 0.55 + 0.45 * s;
  } else if (aKind > 0.5 && aKind < 1.5) {
    twinkle = 0.8 + 0.2 * sin(uTime * 1.3 + phase);
  }

  // Phase 4: floating (dispersed) particles take on the warm gold & red palette;
  // they return to their exact tree colours as they assemble (dL → 0).
  vec3 col = aColor;
  if (dL > 0.0) {
    float lum = dot(aColor, vec3(0.2126, 0.7152, 0.0722));
    vec3 warm = fract(aSeed * 7.31) > 0.86 ? vec3(1.0, 0.12, 0.1) : vec3(1.0, 0.74, 0.36);
    col = mix(aColor, warm * (0.35 + lum * 1.5), dL * 0.6);
  }
  vColor = col * twinkle;
  // Scattered particles soften a little but never vanish.
  vAlpha = rv * (1.0 - 0.15 * scatter);
  vCore = aKind > 1.5 && aKind < 3.5 ? 1.0 : 0.0;

  sizeMul *= 1.0 - 0.08 * scatter;
  float size = aSize * uSize * uPixelRatio * sizeMul / max(-mv.z, 0.1);
  gl_PointSize = min(size, 64.0 * uPixelRatio);
}
