// AURORA — spiral light ribbon. Positions are computed entirely on the GPU so the
// light continuously flows up around the tree.
uniform float uTime;
uniform float uPixelRatio;
uniform float uSize;
uniform float uReveal;
uniform float uBaseY;
uniform float uHeight;
uniform float uBaseRadius;
uniform float uTaper;
uniform float uTurns;
uniform float uSpeed;
uniform float uScatter; // Phase 2: 0 assembled → 1 scattered (ribbon loosens and dims)
uniform float uDisperse; // Phase 4: dispersed scenes hide the ribbon further

attribute float aT;
attribute float aSeed;

varying float vAlpha;
varying float vGlow;

void main() {
  float t = fract(aT + uTime * uSpeed);
  // Keep the ribbon off the very top and bottom.
  float ht = mix(0.04, 0.9, t);
  float angle = ht * uTurns * 6.28318;
  float r = uBaseRadius * pow(1.0 - ht, uTaper) * 1.04 + 0.06;
  // Scattering loosens the spiral outward; a per-particle factor keeps it organic.
  r *= 1.0 + uScatter * (1.1 + fract(aSeed * 5.3) * 1.4);
  float jitter = (aSeed - 0.5) * 0.09;
  vec3 p = vec3(cos(angle) * (r + jitter), uBaseY + ht * uHeight + (fract(aSeed * 13.7) - 0.5) * 0.07, sin(angle) * (r + jitter));

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  // Travelling pulses of light along the ribbon, faded at both ends.
  float pulse = pow(0.5 + 0.5 * sin(ht * 40.0 - uTime * 2.2), 3.0);
  float ends = smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.85, t);
  float reveal = smoothstep(ht, ht + 0.25, uReveal * 1.3 - 0.15);
  vAlpha = ends * reveal * (0.35 + 0.65 * fract(aSeed * 7.31)) * (1.0 - 0.6 * uScatter) * (1.0 - 0.3 * uDisperse);
  vGlow = 0.55 + pulse * 1.1;

  gl_PointSize = min(uSize * uPixelRatio * (0.6 + fract(aSeed * 3.7)) / max(-mv.z, 0.1), 40.0 * uPixelRatio);
}
