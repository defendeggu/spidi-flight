import * as THREE from 'three';
import { LAND, type HeightField, type Runway } from '@spidi-flight/shared';
import { HOUSE_REACH } from './houses';
import { noise, NOISE_GLSL } from './noise';
import { MORPH } from './quadtree';
import { SKY_GLSL, skyUniforms } from './sky';
import type { TileCache } from './tileCache';

/** Is there a wood? Known from the land use; far away, where nothing is known, invented as in the shader. */
export function isForest(field: HeightField, x: number, z: number, slope: number) {
  if (field.landAt(x, z) !== LAND.unknown) return field.inWood(x, z) && field.roadAt(x, z) < 0.2;
  const n = noise(x / 420, z / 420) * 0.62 + noise(x / 130, z / 130) * 0.28 + noise(x / 34, z / 34) * 0.1 - Math.max(0, (field.groundAt(x, z) - 1450) / 900);
  return slope < 1.1 && n + Math.min(0.35, slope * 1.1) > 0.7 && !field.isWater(x, z);
}

/**
 * Ground painted per pixel from the position in the world: fields, woods, rock, shore and water. No vertex colours,
 * so the edges stay smooth at every level of detail. The heights come from textures, see quadtree.ts. Woods, settlements, fields and roads come from OpenStreetMap, the borders of the single fields are invented.
 */
/** Runways painted at the same time: the nearest ones, more of them would cost time in every pixel. */
const NEAREST = 3;

export function terrainMaterial(cache: TileCache, origin: THREE.Vector3) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff }), N = NEAREST, uRunway = { value: Array.from({ length: N }, () => new THREE.Vector4()) }, uHalf = { value: Array.from({ length: N }, () => new THREE.Vector3()) };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, skyUniforms, {
      uHeights: { value: cache.heights },
      uSurface: { value: cache.surface },
      uOrigin: { value: origin },
      uPoints: { value: cache.n },
      uCover: { value: cache.cover },
      uLines: { value: cache.lines },
      uRunway,
      uHalf,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 aNode; attribute vec4 aOwn; attribute vec4 aParent;
        uniform highp sampler2DArray uHeights; uniform vec3 uOrigin; uniform float uPoints;
        varying vec3 vWorld; varying vec3 vOwn; varying vec3 vParent; varying float vMorph;
        float heightAt(vec4 src, vec2 g) {
          vec2 p = src.yz + g * src.w + 1.0, f = fract(p);
          ivec3 i = ivec3(floor(p), int(src.x + 0.5));
          ivec2 lim = ivec2(int(uPoints) - 1);
          #define H(o) texelFetch(uHeights, ivec3(min(i.xy + o, lim), i.z), 0).r
          float a = H(ivec2(0)), b = f.x > 0.0 ? H(ivec2(1, 0)) : a;
          if (f.y <= 0.0) return mix(a, b, f.x);
          return mix(mix(a, b, f.x), mix(H(ivec2(0, 1)), H(ivec2(1)), f.x), f.y);
        }`)
      .replace('#include <begin_vertex>', /* glsl */ `
        vec2 g = position.xz;
        vec3 at = vec3(aNode.x + g.x * aNode.z, heightAt(aOwn, g), aNode.y + g.y * aNode.z);
        float far = distance(at + uOrigin, cameraPosition);
        vMorph = clamp((far - aNode.w * ${MORPH.toFixed(3)}) / (aNode.w * ${(1 - MORPH).toFixed(3)}), 0.0, 1.0);
        g -= fract(g * 0.5) * 2.0 * vMorph;
        vec3 transformed = vec3(aNode.x + g.x * aNode.z, mix(heightAt(aOwn, g), heightAt(aParent, g), vMorph), aNode.y + g.y * aNode.z);
        vWorld = transformed + uOrigin;
        transformed.y -= position.y * (12.0 + aNode.z * 1.2);
        vOwn = vec3((aOwn.yz + g * aOwn.w + 1.5) / uPoints, aOwn.x);
        vParent = vec3((aParent.yz + g * aParent.w + 1.5) / uPoints, aParent.x);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vWorld; varying vec3 vOwn; varying vec3 vParent; varying float vMorph;
        uniform mediump sampler2DArray uSurface; uniform mediump sampler2DArray uCover; uniform mediump sampler2DArray uLines; uniform vec4 uRunway[${N}]; uniform vec3 uHalf[${N}]; uniform float uTime; const float uFar = ${HOUSE_REACH}.0;
        ${NOISE_GLSL} ${SKY_GLSL}
        float gWater; vec3 gUp;
        float forest(vec2 p, float slope, float high, float px) {
          float n = vnoise(p / 420.0) * 0.62 + mix(vnoise(p / 130.0), 0.5, smoothstep(60.0, 170.0, px)) * 0.28 + mix(vnoise(p / 34.0), 0.5, smoothstep(12.0, 34.0, px)) * 0.1 + min(0.35, slope * 1.1) - max(0.0, (high - 1450.0) / 900.0);
          float soft = 0.01 + 0.13 * smoothstep(40.0, 260.0, px);
          return smoothstep(0.7 - soft, 0.7 + soft, n) * (1.0 - smoothstep(0.95, 1.3, slope));
        }
        vec3 meadow(float k) {
          // linear colours: fresh grass, hay, corn, wheat, rape
          vec3 a = vec3(0.145, 0.300, 0.055), b = vec3(0.225, 0.385, 0.075), c = vec3(0.105, 0.235, 0.050), d = vec3(0.420, 0.400, 0.130), e = vec3(0.560, 0.430, 0.170);
          return k < 0.32 ? a : k < 0.58 ? b : k < 0.76 ? c : k < 0.9 ? d : e;
        }
        vec3 ground(vec2 p, float slope, float dist, float high, float px, vec4 land, vec2 lines) {
          // fields of unequal size with slightly bent borders
          vec2 q = vec2(p.x * 0.94 + p.y * 0.34, p.y * 0.94 - p.x * 0.34) + (vnoise4(p / 260.0).xy - 0.5) * 90.0;
          vec2 g = q / vec2(190.0, 120.0);
          g.x += cell(vec2(3.0, g.y)).g;
          vec4 id = cell(g);
          vec2 f = fract(g), e = min(f, 1.0 - f) * vec2(190.0, 120.0);
          float border = min(e.x, e.y), soft = max(1.5, dist * 0.0022);
          // corn and wheat only where OpenStreetMap knows fields
          float crop = land.b > 0.5 || land.a < 0.5 ? 1.0 : 0.0;
          vec3 c = meadow(mix(id.r * 0.6, id.r, crop)) * (0.88 + 0.24 * id.g);
          // rows and mown stripes, only as fine as the pixels allow
          float dir = id.b > 0.5 ? q.x : q.y, rows = id.r > 0.76 && crop > 0.5 ? 3.2 : 11.0;
          c *= 1.0 + 0.09 * sin(dir / rows * 6.283) * (1.0 - smoothstep(rows * 60.0, rows * 220.0, dist));
          // paths and hedges between some of the fields
          float line = 1.0 - smoothstep(1.2, 1.2 + soft, border);
          c = mix(c, id.a > 0.55 ? vec3(0.42, 0.37, 0.26) : vec3(0.07, 0.15, 0.035), line * 0.65);
          // where a pixel covers a whole field only the average is left, otherwise the distance flickers
          c = mix(c, mix(vec3(0.165, 0.312, 0.062), vec3(0.235, 0.310, 0.092), crop), smoothstep(35.0, 150.0, px));
          c *= 0.86 + 0.28 * vnoise(p / 47.0);
          float near = 1.0 - smoothstep(120.0, 900.0, dist);
          if (near > 0.0) c *= 1.0 + near * (0.34 * (vnoise(p / 2.3) - 0.5) + 0.3 * (vnoise(p / 0.6) - 0.5) * (1.0 - smoothstep(20.0, 160.0, dist)));
          // villages: gardens, yards and, too far away for houses, a pattern of roofs; grey where it is industry
          float built = smoothstep(0.2, 0.35, land.g + (vnoise(p / 13.0) - 0.5) * 0.12), paved = smoothstep(0.65, 0.85, land.g);
          if (built > 0.0) {
          vec3 garden = mix(vec3(0.150, 0.265, 0.075), vec3(0.330, 0.310, 0.250), smoothstep(0.45, 0.75, vnoise(p / 7.0))) * (0.85 + 0.3 * vnoise(p / 23.0));
          garden = mix(garden, vec3(0.300, 0.295, 0.285) * (0.85 + 0.3 * vnoise(p / 19.0)), paved);
          vec4 roof = cell(p / 21.0);
          vec3 roofs = mix(garden, roof.g > 0.5 ? vec3(0.270, 0.105, 0.065) : vec3(0.300, 0.270, 0.230), step(0.52, roof.r));
          garden = mix(garden, mix(roofs, vec3(0.235, 0.215, 0.140), smoothstep(8.0, 26.0, px)), smoothstep(uFar * 0.86, uFar, dist));
          c = mix(c, garden, built);
          }
          float strip = 0.0, near2 = 1.0 - smoothstep(20.0, 260.0, dist);
          for (int i = 0; i < ${N}; i++) {
            // the runway: short grass, mown in stripes, worn in the middle and where wheels touch down
            vec2 o = p - uRunway[i].xy;
            float along = dot(o, uRunway[i].zw), across = -o.x * uRunway[i].w + o.y * uRunway[i].z;
            float on = (1.0 - smoothstep(uHalf[i].y - 0.6, uHalf[i].y + 0.6, abs(across))) * (1.0 - smoothstep(uHalf[i].x - 0.8, uHalf[i].x + 0.8, abs(along)));
            if (on <= 0.0) continue;
            vec3 lawn = mix(vec3(0.150, 0.300, 0.062), vec3(0.205, 0.370, 0.085), smoothstep(-0.12, 0.12, sin(across / 5.0 * 3.1416)));
            lawn *= (0.86 + 0.28 * vnoise(p / 14.0)) * (1.0 + 0.35 * near2 * (vnoise(p / 0.45) - 0.5) + 0.3 * near2 * (vnoise(p / 1.9) - 0.5));
            float worn = smoothstep(7.0, 1.0, abs(across)) * (0.25 + 0.6 * smoothstep(0.45, 0.8, abs(along) / uHalf[i].x)) * vnoise(vec2(across * 0.7, along * 0.06));
            vec3 top = mix(lawn, vec3(0.29, 0.235, 0.13), worn * 0.6);
            if (uHalf[i].z > 0.5) {
              // asphalt: dark where wheels touch down, dashes in the middle, bars at the ends, a line along each side
              float l = abs(along), w = abs(across), half_ = uHalf[i].y, end = uHalf[i].x - l, soft = 0.12 + px * 0.6;
              top = vec3(0.150, 0.152, 0.158) * (0.88 + 0.16 * vnoise(p / 5.0) + 0.08 * vnoise(p / 0.7)) * (1.0 - 0.3 * smoothstep(half_ * 0.45, 0.0, w) * smoothstep(420.0, 250.0, end) * smoothstep(60.0, 130.0, end));
              float dash = (1.0 - smoothstep(0.35, 0.35 + soft, w)) * smoothstep(0.0, soft, 15.0 - abs(mod(along, 50.0) - 25.0)) * step(70.0, end);
              float bars = step(6.0, end) * step(end, 36.0) * smoothstep(0.45 - soft, 0.45 + soft, abs(fract(across / 3.6) - 0.5) * 2.0) * step(w, half_ - 1.5) * step(0.9, w);
              float side = 1.0 - smoothstep(0.3, 0.3 + soft, abs(w - half_ + 0.9));
              top = mix(top, vec3(0.74), max(max(dash, bars), side) * 0.9);
            }
            c = mix(c, top, on);
            strip = max(strip, on);
          }
          float edge = 0.08 + 0.2 * smoothstep(20.0, 120.0, px);
          float wood = mix(forest(p, slope, high, px), smoothstep(0.5 - edge, 0.5 + edge, land.r + (vnoise(p / 9.0) - 0.5) * 0.3), land.a) * (1.0 - strip);
          if (wood > 0.0) {
          vec3 trees = vec3(0.030, 0.092, 0.030) * (0.55 + 0.6 * vnoise(p / 9.0) + 0.55 * vnoise(p / 75.0));
          c = mix(c, trees, wood);
          }
          // up in the mountains: pastures without fields, then rock, and snow above 2700 m
          if (high > 900.0) {
          float alp = smoothstep(1050.0, 1500.0, high + 160.0 * (vnoise(p / 300.0) - 0.5));
          c = mix(c, vec3(0.150, 0.235, 0.075) * (0.75 + 0.5 * vnoise(p / 38.0)), alp * (1.0 - wood) * (1.0 - strip));
          }
          if (slope > 0.35 || high > 1650.0) {
          float rough = 0.3 * (vnoise(p / 18.0) - 0.5) + 0.25 * (vnoise(p / 90.0) - 0.5), up = clamp((high - 1700.0) / 900.0, 0.0, 1.0);
          float bare = smoothstep(0.92, 1.2, slope + rough + up * 0.75);
          c = mix(c, vec3(0.255, 0.250, 0.235) * (0.62 + 0.45 * vnoise(p / vec2(6.0, 14.0)) + 0.35 * vnoise(vec2(high / 22.0, p.x / 260.0))), bare);
          }
          if (high > 2300.0) {
          float snow = smoothstep(2550.0, 2950.0, high + 300.0 * (vnoise(p / 160.0) - 0.5) - slope * 420.0);
          c = mix(c, vec3(0.82, 0.87, 0.93), snow);
          }
          // roads and railway lie on top of everything
          c = mix(c, vec3(0.215, 0.215, 0.220) * (0.92 + 0.16 * vnoise(p / 3.0)), smoothstep(0.22, 0.5, lines.x));
          return mix(c, vec3(0.170, 0.135, 0.110), smoothstep(0.22, 0.5, lines.y));
        }`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', /* glsl */ `vec4 diffuseColor = vec4( diffuse, opacity );
        {
          vec2 p = vWorld.xz;
          float px = max(length(dFdx(p)), length(dFdy(p)));
          vec4 s = mix(texture(uSurface, vOwn), texture(uSurface, vParent), vMorph);
          vec4 land = mix(texture(uCover, vOwn), texture(uCover, vParent), vMorph);
          vec2 lines = mix(texture(uLines, vOwn).rg, texture(uLines, vParent).rg, vMorph);
          vec2 tilt = s.xy * 2.0 - 1.0;
          tilt *= step(0.006, length(tilt));
          gUp = normalize(vec3(tilt.x, sqrt(max(0.02, 1.0 - dot(tilt, tilt))), tilt.y));
          float dist = distance(vWorld, cameraPosition), slope = length(gUp.xz) / max(0.1, gUp.y);
          float wet = s.b + (vnoise(p / 11.0) - 0.5) * 0.12;
          // roads and railways cross the rivers
          float bridge = smoothstep(0.22, 0.5, max(lines.x, lines.y));
          gWater = smoothstep(0.47, 0.53, wet) * (1.0 - bridge);
          // open water needs no ground
          vec3 c = wet > 0.56 && bridge <= 0.0 ? vec3(0.0) : ground(p, slope, dist, vWorld.y, px, land, lines);
          // reeds and a light strip along the shore
          c = mix(c, vec3(0.33, 0.33, 0.17), smoothstep(0.12, 0.45, wet) * 0.7 * (1.0 - bridge));
          diffuseColor.rgb = mix(c, mix(vec3(0.10, 0.22, 0.20), vec3(0.012, 0.075, 0.115), smoothstep(0.5, 0.95, wet)), gWater);
        }`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(mix(gUp, vec3(0.0, 1.0, 0.0), gWater), 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
      .replace('#include <opaque_fragment>', /* glsl */ `
        if (gWater > 0.0) {
          vec3 toEye = normalize(cameraPosition - vWorld);
          float dist = distance(vWorld, cameraPosition), calm = 1.0 / (1.0 + dist * 0.0012);
          vec2 p = vWorld.xz;
          vec2 w = (vnoise4(p / 7.0 + uTime * vec2(0.35, 0.22)).xy - 0.5) * 0.10 + (vnoise4(p / 2.1 - uTime * vec2(0.5, 0.31)).zw - 0.5) * 0.09 * calm + (vnoise4(p / 60.0 + uTime * 0.05).xy - 0.5) * 0.05;
          // waves finer than a pixel only make noise
          w *= mix(1.0, 0.12, smoothstep(2.0, 30.0, max(length(dFdx(p)), length(dFdy(p)))));
          vec3 n = normalize(vec3(w.x, 1.0, w.y)), r = reflect(-toEye, n);
          r.y = abs(r.y);
          float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(n, toEye), 0.0), 5.0);
          vec3 water = outgoingLight * 0.8 + skyColor(r) * fresnel * 0.9;
          water += vec3(1.0, 0.9, 0.7) * pow(max(dot(r, uSun), 0.0), 240.0) * 2.2;
          outgoingLight = mix(outgoingLight, water, gWater);
        }
        #include <opaque_fragment>`);
  };
  /** Before each view: which runways are painted. */
  const near = (runways: readonly Runway[], camera: THREE.Vector3) => {
    const far = (r: Runway) => Math.hypot(r.spec.x - camera.x, r.spec.z - camera.z);
    [...runways].filter((r) => !r.pad).sort((a, b) => far(a) - far(b)).slice(0, N).forEach((r, i) => {
      uRunway.value[i].set(r.spec.x, r.spec.z, r.dx, r.dz);
      uHalf.value[i].set(r.spec.length / 2, r.spec.width / 2, Number(r.spec.surface === 'asphalt'));
    });
  };
  return { mat, near };
}
