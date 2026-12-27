import * as THREE from 'three';
import type { HeightField, Runway } from '@spidi-flight/shared';
import { noise, NOISE_GLSL } from './noise';
import { SKY_GLSL, skyUniforms } from './sky';

const CLEAR = 230;

/** Distance to the centre line of the runway. */
function runwayDistance(r: Runway, x: number, z: number) {
  const { along, across } = r.local(x, z), half = r.spec.length / 2;
  return Math.hypot(Math.max(0, Math.abs(along) - half), across);
}

/** Placeholder for the land use of M3; must match `forest` in the shader. */
export function isForest(field: HeightField, runway: Runway, x: number, z: number, slope: number) {
  const n = noise(x / 420, z / 420) * 0.62 + noise(x / 130, z / 130) * 0.28 + noise(x / 34, z / 34) * 0.1;
  return n + Math.min(0.35, slope * 1.1) > 0.7 && runwayDistance(runway, x, z) > CLEAR && !field.isWater(x, z);
}

/** Share of water per cell, blurred so that the shore becomes a smooth line. */
export function waterMask(field: HeightField, cell = 20) {
  const b = field.bounds, w = Math.round((b.x1 - b.x0) / cell), h = Math.round((b.z1 - b.z0) / cell), raw = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) raw[r * w + c] = field.isWater(b.x0 + (c + 0.5) * cell, b.z0 + (r + 0.5) * cell) ? 255 : 0;
  for (let r = 0; r < h; r++)
    for (let c = 0; c < w; c++) {
      let s = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += raw[Math.min(h - 1, Math.max(0, r + j)) * w + Math.min(w - 1, Math.max(0, c + i))] * (2 - Math.abs(i)) * (2 - Math.abs(j));
      out[r * w + c] = s / 16;
    }
  const t = new THREE.DataTexture(out, w, h, THREE.RedFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/**
 * Ground painted per pixel from the position in the world: fields, woods, rock, shore and water. No vertex colours,
 * so the edges stay smooth at every level of detail. M3 swaps the invented fields and woods for real land use.
 */
export function terrainMaterial(field: HeightField, runway: Runway) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff }), b = field.bounds, r = runway.spec;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, skyUniforms, {
      uWater: { value: waterMask(field) },
      uArea: { value: new THREE.Vector4(b.x0, b.z0, 1 / (b.x1 - b.x0), 1 / (b.z1 - b.z0)) },
      uRunway: { value: new THREE.Vector4(r.x, r.z, runway.dx, runway.dz) },
      uHalf: { value: r.length / 2 },
      uWide: { value: r.width / 2 },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld; varying vec3 vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = (modelMatrix * vec4(position, 1.0)).xyz; vUp = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vWorld; varying vec3 vUp;
        uniform sampler2D uWater; uniform vec4 uArea; uniform vec4 uRunway; uniform float uHalf; uniform float uWide; uniform float uTime;
        ${NOISE_GLSL} ${SKY_GLSL}
        float gWater;
        float forest(vec2 p, float slope) {
          vec2 d = p - uRunway.xy;
          float along = dot(d, uRunway.zw), across = -d.x * uRunway.w + d.y * uRunway.z;
          float clear = length(vec2(max(0.0, abs(along) - uHalf), across));
          float n = vnoise(p / 420.0) * 0.62 + vnoise(p / 130.0) * 0.28 + vnoise(p / 34.0) * 0.1 + min(0.35, slope * 1.1);
          return smoothstep(0.69, 0.71, n) * smoothstep(${CLEAR - 15}.0, ${CLEAR + 15}.0, clear);
        }
        vec3 meadow(float k) {
          // linear colours: fresh grass, hay, corn, wheat, rape
          vec3 a = vec3(0.145, 0.300, 0.055), b = vec3(0.225, 0.385, 0.075), c = vec3(0.105, 0.235, 0.050), d = vec3(0.420, 0.400, 0.130), e = vec3(0.560, 0.430, 0.170);
          return k < 0.32 ? a : k < 0.58 ? b : k < 0.76 ? c : k < 0.9 ? d : e;
        }
        vec3 ground(vec2 p, float slope, float dist) {
          // fields of unequal size with slightly bent borders
          vec2 q = vec2(p.x * 0.94 + p.y * 0.34, p.y * 0.94 - p.x * 0.34) + (vnoise4(p / 260.0).xy - 0.5) * 90.0;
          vec2 g = q / vec2(190.0, 120.0);
          g.x += cell(vec2(3.0, g.y)).g;
          vec4 id = cell(g);
          vec2 f = fract(g), e = min(f, 1.0 - f) * vec2(190.0, 120.0);
          float border = min(e.x, e.y), soft = max(1.5, dist * 0.0022);
          vec3 c = meadow(id.r) * (0.88 + 0.24 * id.g);
          // rows and mown stripes, only as fine as the pixels allow
          float dir = id.b > 0.5 ? q.x : q.y, rows = id.r > 0.76 ? 3.2 : 11.0;
          c *= 1.0 + 0.09 * sin(dir / rows * 6.283) * (1.0 - smoothstep(rows * 60.0, rows * 220.0, dist));
          // paths and hedges between some of the fields
          float line = 1.0 - smoothstep(1.2, 1.2 + soft, border);
          c = mix(c, id.a > 0.55 ? vec3(0.42, 0.37, 0.26) : vec3(0.07, 0.15, 0.035), line * 0.65);
          c *= 0.86 + 0.28 * vnoise(p / 47.0);
          float near = 1.0 - smoothstep(120.0, 900.0, dist);
          c *= 1.0 + near * (0.34 * (vnoise(p / 2.3) - 0.5) + 0.3 * (vnoise(p / 0.6) - 0.5) * (1.0 - smoothstep(20.0, 160.0, dist)));
          // the runway: short grass, mown in stripes, worn in the middle and where wheels touch down
          vec2 o = p - uRunway.xy;
          float along = dot(o, uRunway.zw), across = -o.x * uRunway.w + o.y * uRunway.z;
          float strip = (1.0 - smoothstep(uWide - 0.6, uWide + 0.6, abs(across))) * (1.0 - smoothstep(uHalf - 0.8, uHalf + 0.8, abs(along)));
          float fine = 1.0 - smoothstep(20.0, 260.0, dist);
          vec3 lawn = mix(vec3(0.150, 0.300, 0.062), vec3(0.205, 0.370, 0.085), smoothstep(-0.12, 0.12, sin(across / 5.0 * 3.1416)));
          lawn *= (0.86 + 0.28 * vnoise(p / 14.0)) * (1.0 + 0.35 * fine * (vnoise(p / 0.45) - 0.5) + 0.3 * fine * (vnoise(p / 1.9) - 0.5));
          float worn = smoothstep(7.0, 1.0, abs(across)) * (0.25 + 0.6 * smoothstep(0.45, 0.8, abs(along) / uHalf)) * vnoise(vec2(across * 0.7, along * 0.06));
          lawn = mix(lawn, vec3(0.29, 0.235, 0.13), worn * 0.6);
          c = mix(c, lawn, strip);
          float wood = forest(p, slope);
          vec3 trees = vec3(0.030, 0.092, 0.030) * (0.55 + 0.6 * vnoise(p / 9.0) + 0.55 * vnoise(p / 75.0));
          c = mix(c, trees, wood);
          float bare = smoothstep(0.8, 1.05, slope + 0.25 * (vnoise(p / 18.0) - 0.5));
          return mix(c, vec3(0.27, 0.26, 0.235) * (0.7 + 0.6 * vnoise(p / vec2(6.0, 14.0))), bare);
        }`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', /* glsl */ `vec4 diffuseColor = vec4( diffuse, opacity );
        {
          vec2 p = vWorld.xz;
          float dist = distance(vWorld, cameraPosition), slope = sqrt(max(0.0, 1.0 - vUp.y * vUp.y)) / max(0.1, vUp.y);
          float wet = texture2D(uWater, (p - uArea.xy) * uArea.zw).r + (vnoise(p / 11.0) - 0.5) * 0.12;
          gWater = smoothstep(0.47, 0.53, wet);
          vec3 c = ground(p, slope, dist);
          // reeds and a light strip along the shore
          c = mix(c, vec3(0.33, 0.33, 0.17), smoothstep(0.12, 0.45, wet) * 0.7);
          diffuseColor.rgb = mix(c, mix(vec3(0.10, 0.22, 0.20), vec3(0.012, 0.075, 0.115), smoothstep(0.5, 0.95, wet)), gWater);
        }`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        if (gWater > 0.0) {
          vec3 toEye = normalize(cameraPosition - vWorld);
          float dist = distance(vWorld, cameraPosition), calm = 1.0 / (1.0 + dist * 0.0012);
          vec2 p = vWorld.xz;
          vec2 w = (vnoise4(p / 7.0 + uTime * vec2(0.35, 0.22)).xy - 0.5) * 0.10 + (vnoise4(p / 2.1 - uTime * vec2(0.5, 0.31)).zw - 0.5) * 0.09 * calm + (vnoise4(p / 60.0 + uTime * 0.05).xy - 0.5) * 0.05;
          vec3 n = normalize(vec3(w.x, 1.0, w.y)), r = reflect(-toEye, n);
          r.y = abs(r.y);
          float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(n, toEye), 0.0), 5.0);
          vec3 water = outgoingLight * 0.8 + skyColor(r) * fresnel * 0.9;
          water += vec3(1.0, 0.9, 0.7) * pow(max(dot(r, uSun), 0.0), 240.0) * 2.2;
          outgoingLight = mix(outgoingLight, water, gWater);
        }
        #include <opaque_fragment>`);
  };
  return mat;
}
