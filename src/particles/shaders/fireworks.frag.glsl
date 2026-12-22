// AURORA — fireworks fragment shader: soft glowing points with a bright core.
varying vec3 vColor;
varying float vAlpha;
varying float vCore;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float a = pow(smoothstep(0.5, 0.0, d), 1.8);
  a += vCore * smoothstep(0.14, 0.0, d) * 0.7;
  gl_FragColor = vec4(vColor, a * vAlpha);
  #include <colorspace_fragment>
}
