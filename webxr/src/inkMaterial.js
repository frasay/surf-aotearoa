import * as THREE from 'three';

/**
 * Surf Aotearoa — Watery Gouache Paint + Ultra-Fine Stipple Dot + 16mm Ink Shader.
 *
 * Layers:
 *  1. Translucent watery gouache pigment wash (with subtle wet-edge pooling & paper tooth)
 *  2. Ultra-fine high-density (~2.2px) 45-degree stipple dot shading for near-realistic tonal modeling
 *  3. Delicate pencil cross-hatching in deep shadows
 *  4. Crisp Fresnel ink contour lines so every architectural & landscape detail pops
 *  5. Subtle 18fps 16mm celluloid film grain
 */

export const inkSharedUniforms = {
  u_time: { value: 0.0 },
  u_sun_dir: { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() },
};

const GOUACHE_VERT = /* glsl */ `
varying vec3 v_world_pos;
varying vec3 v_world_normal;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  v_world_pos = wp.xyz;
  v_world_normal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const GOUACHE_FRAG = /* glsl */ `
precision highp float;

uniform float u_time;
uniform vec3 u_sun_dir;
uniform vec3 u_wash_color;     // Watery gouache midtone pigment color
uniform vec3 u_light_color;    // Bright sunlit gouache highlight color
uniform vec3 u_ink_color;      // Fine stipple dot, shadow hatch & contour ink color
uniform float u_wash_opacity;  // How strongly the watery gouache fills behind the dots/lines
uniform float u_base_tone;     // 0.0 (dark) .. 1.0 (bright)
uniform float u_contrast;      // Overexposed film contrast
uniform float u_dot_scale;     // Ultra-fine stipple dot spacing (~2.1..2.6 px)
uniform float u_outline_str;   // Fresnel ink edge strength
uniform float u_hatch_str;     // Shadow pencil hatch strength
uniform float u_grain_str;     // 16mm celluloid film grain

varying vec3 v_world_pos;
varying vec3 v_world_normal;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float value_noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0,0,0));
  float n100 = hash31(i + vec3(1,0,0));
  float n010 = hash31(i + vec3(0,1,0));
  float n110 = hash31(i + vec3(1,1,0));
  float n001 = hash31(i + vec3(0,0,1));
  float n101 = hash31(i + vec3(1,0,1));
  float n011 = hash31(i + vec3(0,1,1));
  float n111 = hash31(i + vec3(1,1,1));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}

void main() {
  vec3 N = normalize(v_world_normal);
  vec3 L = normalize(u_sun_dir);
  vec3 V = normalize(cameraPosition - v_world_pos);

  float ndotl = dot(N, L) * 0.5 + 0.5;
  float rim = 1.0 - clamp(dot(N, V), 0.0, 1.0);

  // Painterly watery gouache pigment wash modulation (soft wet-on-wet variation)
  float wash_n1 = value_noise3(v_world_pos * 0.55);
  float wash_n2 = value_noise3(v_world_pos * 1.9 + vec3(3.1, 1.7, 5.4));
  float gouache_var = (wash_n1 * 0.65 + wash_n2 * 0.35) - 0.5;

  float lum = u_base_tone * (0.28 + 0.90 * pow(ndotl, 0.85)) + gouache_var * 0.14;
  lum = clamp((lum - 0.11) * u_contrast + 0.13, 0.0, 1.0);

  // 1. Translucent Watery Gouache Paint Base (tinted pigment over warm watercolor paper)
  vec3 paper_white = vec3(0.975, 0.972, 0.945);
  vec3 pigment = mix(u_wash_color * 0.72, u_light_color, smoothstep(0.18, 0.88, lum));
  // Subtle watery dilution blooms where paper peeks through
  float dilution = clamp(u_wash_opacity + gouache_var * 0.22 - smoothstep(0.76, 0.98, lum) * 0.28, 0.22, 0.95);
  vec3 gouache_base = mix(paper_white, pigment, dilution);

  // 2. Ultra-Fine Dense 45-degree Stipple Dots (pushing toward fine etching / photoreal stipple)
  vec2 sc = gl_FragCoord.xy / u_dot_scale;
  float c45 = 0.7071;
  vec2 rot_sc = vec2(sc.x * c45 - sc.y * c45, sc.x * c45 + sc.y * c45);
  vec2 cell = fract(rot_sc) - 0.5;
  float dist_dot = length(cell);

  float dot_radius = (1.0 - lum) * 0.64;
  float dot_ink = 1.0 - smoothstep(dot_radius - 0.14, dot_radius + 0.14, dist_dot);

  // 3. Fine pencil cross-hatching in deep shadow crevices
  float hatch_coord = (gl_FragCoord.x * 0.78 + gl_FragCoord.y * 0.56) * 0.52;
  float hatch_line = smoothstep(0.58, 0.90, sin(hatch_coord + wash_n1 * 2.5));
  float hatch_mask = (1.0 - smoothstep(0.08, 0.44, lum)) * hatch_line * u_hatch_str;

  // 4. Crisp Fresnel ink contour outline
  float outline = smoothstep(0.58, 0.78, rim) * u_outline_str;

  // Layer fine stipple dots + hatching + crisp ink contour ON TOP of the watery gouache wash
  float stipple_alpha = clamp(max(dot_ink * 0.62, hatch_mask * 0.65), 0.0, 1.0);
  vec3 col = mix(gouache_base, u_ink_color, stipple_alpha);

  // Crisp dark contour ink line along edges
  col = mix(col, u_ink_color * 0.42, outline);

  // Atmospheric watery coastal gouache mist in the distance
  float dist = length(v_world_pos - cameraPosition);
  float haze = smoothstep(115.0, 275.0, dist);
  col = mix(col, vec3(0.90, 0.95, 0.96), haze * 0.72);

  // 18fps 16mm celluloid film grain
  float film_frame = floor(u_time * 18.0);
  float grain = (hash12(floor(gl_FragCoord.xy * 0.5) + film_frame * 17.3) - 0.5) * u_grain_str;
  col = clamp(col + vec3(grain), 0.03, 1.0);

  gl_FragColor = vec4(col, 1.0);
}
`;

export function createInkMaterial({
  washColor = null,
  lightColor = 0xf7f6f0,
  inkColor = 0x16181c,
  washOpacity = 0.78,
  tone = 0.72,
  contrast = 1.24,
  dotScale = 2.25,
  outline = 0.88,
  hatch = 0.55,
  grain = 0.10,
  side = THREE.FrontSide,
} = {}) {
  const effectiveWash = washColor !== null ? washColor : lightColor;
  return new THREE.ShaderMaterial({
    side,
    uniforms: {
      u_time: inkSharedUniforms.u_time,
      u_sun_dir: inkSharedUniforms.u_sun_dir,
      u_wash_color: { value: new THREE.Color(effectiveWash) },
      u_light_color: { value: new THREE.Color(lightColor) },
      u_ink_color: { value: new THREE.Color(inkColor) },
      u_wash_opacity: { value: washOpacity },
      u_base_tone: { value: tone },
      u_contrast: { value: contrast },
      u_dot_scale: { value: dotScale },
      u_outline_str: { value: outline },
      u_hatch_str: { value: hatch },
      u_grain_str: { value: grain },
    },
    vertexShader: GOUACHE_VERT,
    fragmentShader: GOUACHE_FRAG,
  });
}
