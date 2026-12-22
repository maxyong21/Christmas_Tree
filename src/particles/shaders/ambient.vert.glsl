// AURORA — atmospheric particles (floating dust and distant stars).
// Dust drifts upward and wraps inside a box; stars only twinkle.
uniform float uTime;
uniform float uPixelRatio;
uniform float uSize;
uniform float uDrift;      // 0 = static stars, 1 = drifting dust
uniform vec3 uBoxMin;
uniform vec3 uBoxSize;
uniform float uOpacity;

attribute vec3 aColor;
attribute float aSize;
attribute float aSeed;

varying vec3 vColor;
varying float vAlpha;

void main() {
  vec3 p = position;
  float phase = aSeed * 6.28318;

  if (uDrift > 0.5) {
    p.y += uTime * (0.05 + aSeed * 0.09);
    p.x += sin(uTime * 0.13 + phase) * 0.6;
    p.z += cos(uTime * 0.11 + phase * 1.3) * 0.4;
    p = uBoxMin + mod(p - uBoxMin, uBoxSize);
  }

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  float tw = 0.55 + 0.45 * sin(uTime * (0.4 + aSeed * 1.6) + phase * 4.0);
  vColor = aColor * tw;

  float dist = max(-mv.z, 0.1);
  float size = aSize * uSize * uPixelRatio / dist;
  // Fade dust that gets too close to the camera (large out-of-focus bokeh).
  float nearFade = uDrift > 0.5 ? smoothstep(1.5, 5.0, dist) : 1.0;
  vAlpha = uOpacity * nearFade;
  gl_PointSize = clamp(size, 0.0, 28.0 * uPixelRatio);
}
