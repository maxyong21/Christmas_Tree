// AURORA — tree particle fragment shader. Soft discs with an optional hot core.
varying vec3 vColor;
varying float vAlpha;
varying float vCore;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;

  float soft = smoothstep(0.5, 0.0, d);
  float a = pow(soft, 1.7);
  // Lights and sparkles get a brighter pin-point core.
  a += vCore * smoothstep(0.16, 0.0, d) * 0.8;

  gl_FragColor = vec4(vColor, a * vAlpha);
  #include <colorspace_fragment>
}
