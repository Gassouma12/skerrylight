/** Calm sea: depth colour, drifting swell, foam at the shore, and lamplight broken up by the waves. */
export const WATER_VERTEX = `#version 300 es
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}`;

export const WATER_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uShore;
uniform sampler2D uLamps;
uniform float uTime;
uniform vec4 uWorld;
uniform vec4 uCoast;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float swell(vec2 p, float t) {
  float h = noise(p * 1.3 + vec2(t * 0.16, t * 0.1)) * 0.9;
  h += noise(mat2(0.8, 0.6, -0.6, 0.8) * p * 3.1 + vec2(-t * 0.24, t * 0.17)) * 0.42;
  h += noise(mat2(0.6, -0.8, 0.8, 0.6) * p * 7.4 + vec2(t * 0.4, -t * 0.3)) * 0.19;
  return h;
}
void main() {
  vec2 p = uWorld.xy + vUV * uWorld.zw;
  vec2 s = (p - uCoast.xy) / uCoast.zw;
  float inside = step(0.0, s.x) * step(s.x, 1.0) * step(0.0, s.y) * step(s.y, 1.0);
  float d = mix(1.5, (texture(uShore, s).r * 255.0 - 128.0) / 84.0, inside);
  float t = uTime;

  float e = 0.045;
  float h = swell(p, t);
  vec2 slope = vec2(swell(p + vec2(e, 0.0), t) - h, swell(p + vec2(0.0, e), t) - h) / e;
  vec3 n = normalize(vec3(-slope * 0.34, 1.0));

  vec3 deep = vec3(0.100, 0.330, 0.480);
  vec3 mid = vec3(0.160, 0.445, 0.580);
  vec3 shoal = vec3(0.430, 0.700, 0.720);
  float reach = d + (noise(p * 2.0) - 0.5) * 0.18;
  vec3 col = mix(shoal, mid, smoothstep(0.02, 0.42, reach));
  col = mix(col, deep, smoothstep(0.36, 1.45, reach));
  col *= 0.93 + 0.12 * h;

  // Soft light web on the shallow bed.
  float web = abs(noise(p * 6.5 + t * 0.35) - noise(p * 6.5 - t * 0.28 + 19.0));
  col += vec3(0.16, 0.24, 0.18) * pow(1.0 - web, 9.0) * smoothstep(0.55, 0.05, d) * 0.12;

  // Dusk sky from the upper left.
  float sky = pow(max(dot(n, normalize(vec3(-0.5, -0.62, 0.6))), 0.0), 10.0);
  col += vec3(0.62, 0.44, 0.34) * sky * 0.05;
  float glint = pow(max(dot(n, normalize(vec3(-0.36, -0.44, 0.82))), 0.0), 90.0);
  float broken = smoothstep(0.45, 0.8, noise(vec2(p.x * 9.0, p.y * 30.0 + t * 1.3)));
  col += vec3(0.62, 0.66, 0.60) * glint * broken * 0.06;

  // Lamps: a warm pool, plus streaks where the swell turns it back to us.
  float lamp = texture(uLamps, s + n.xy * 0.012).r * inside;
  float streak = smoothstep(0.42, 0.9, noise(vec2(p.x * 5.0 + t * 0.3, p.y * 34.0 + h * 5.0 - t * 1.1)));
  col += vec3(1.0, 0.60, 0.25) * lamp * (0.03 + 0.12 * streak);

  // Foam: a restless edge and two rollers coming in.
  float ragged = noise(p * 9.0 + vec2(t * 0.22, -t * 0.17));
  float edge = 1.0 - smoothstep(0.0, 0.05 + 0.055 * ragged, d);
  float run = fract(d * 1.9 + t * 0.085 + (noise(p * 1.6) - 0.5) * 0.7);
  float roller = smoothstep(0.075, 0.0, abs(run - 0.5)) * smoothstep(0.78, 0.08, d) * smoothstep(0.34, 0.72, noise(p * 11.0 - t * 0.12));
  float foam = clamp(edge * (0.5 + 0.5 * ragged) + roller * 0.62, 0.0, 1.0);
  col = mix(col, vec3(0.90, 0.96, 0.95), foam * 0.55);

  finalColor = vec4(col, 1.0);
}`;
