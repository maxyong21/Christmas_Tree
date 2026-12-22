uniform vec3 uColor;
varying float vAlpha;
varying float vGlow;

void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float a = pow(smoothstep(0.5, 0.0, d), 1.8);
  gl_FragColor = vec4(uColor * vGlow, a * vAlpha);
  #include <colorspace_fragment>
}
