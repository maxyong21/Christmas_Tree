// AURORA — procedural fireworks. Every particle stores its origin, initial velocity and
// timing; the trajectory (air drag + gravity), fading and sparkle are evaluated here,
// so the CPU only writes a particle once, when its rocket or burst is spawned.
uniform float uTime;
uniform float uPixelRatio;
uniform float uSize;
uniform float uGravity;

attribute vec3 aVelocity;
attribute vec3 aColor;
attribute vec4 aTiming; // start, life, size, trail lag
attribute vec4 aMotion; // drag, gravity scale, kind (0 spark, 1 crackle, 2 rocket, 3 flash), trail fade

varying vec3 vColor;
varying float vAlpha;
varying float vCore;

float hash(float n) {
  return fract(sin(n) * 43758.5453123);
}

void main() {
  float age = uTime - aTiming.x - aTiming.w;
  float life = aTiming.y;
  if (age < 0.0 || age > life) {
    // Dead or not yet born: collapse off-screen.
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    vColor = vec3(0.0);
    vCore = 0.0;
    return;
  }

  float drag = max(aMotion.x, 0.001);
  float kind = aMotion.z;
  // Closed-form motion with linear drag: x(t) = v (1 - e^{-kt}) / k, plus gravity.
  vec3 p = position + aVelocity * ((1.0 - exp(-drag * age)) / drag);
  p.y -= 0.5 * uGravity * aMotion.y * age * age;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  float x = age / life;
  float seed = dot(aVelocity, vec3(12.9898, 78.233, 37.719)) + aTiming.x;
  vec3 hot = vec3(1.35, 1.2, 0.95);
  float alpha;
  float sizeMul;
  vec3 color;

  if (kind > 2.5) {
    // Burst flash: a quick bloom of light at the shell's centre.
    alpha = exp(-age * 11.0) * 0.55;
    sizeMul = 1.0 + age * 5.0;
    color = mix(hot, aColor, 0.4);
  } else if (kind > 1.5) {
    // Rising rocket: steady ember with a soft start.
    alpha = smoothstep(0.0, 0.12, age) * (0.75 + 0.25 * sin(age * 40.0 + seed));
    sizeMul = 1.0;
    color = aColor;
  } else {
    // Sparks: white-hot at birth, cooling into their colour, then fading out.
    alpha = pow(1.0 - x, 1.5) * smoothstep(0.0, 0.03, age);
    sizeMul = 1.0 - 0.45 * x;
    color = mix(hot, aColor, smoothstep(0.0, 0.22, x)) * (1.0 + 0.9 * exp(-age * 7.0));
    if (kind > 0.5 && x > 0.45) {
      // Crackle: glittering flicker late in life.
      float f = hash(floor(uTime * 22.0) + seed);
      alpha *= step(0.42, f) * 1.6;
      sizeMul *= 1.15;
    }
  }

  vColor = color;
  vAlpha = alpha * aMotion.w;
  vCore = kind > 2.5 ? 0.0 : 1.0;
  float size = aTiming.z * uSize * uPixelRatio * sizeMul / max(-mv.z, 0.1);
  gl_PointSize = clamp(size, 1.0 * uPixelRatio, 48.0 * uPixelRatio);
}
