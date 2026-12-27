import * as THREE from 'three';
import type { HeightField, Runway } from '@spidi-flight/shared';
import { noise, NOISE_GLSL } from './noise';
import { MORPH } from './quadtree';
import { SKY_GLSL, skyUniforms } from './sky';
import type { TileCache } from './tileCache';

const CLEAR = 230;

/** Distance to the centre line of the runway. */
function runwayDistance(r: Runway, x: number, z: number) {
  const { along, across } = r.local(x, z), half = r.spec.length / 2;
  return Math.hypot(Math.max(0, Math.abs(along) - half), across);
}

/** Placeholder for the land use of M3; must match `forest` in the shader. */
export function isForest(field: HeightField, runway: Runway, x: number, z: number, slope: number) {
  const n = noise(x / 420, z / 420) * 0.62 + noise(x / 130, z / 130) * 0.28 + noise(x / 34, z / 34) * 0.1 - Math.max(0, (field.groundAt(x, z) - 1450) / 900);
  return slope < 1.1 && n + Math.min(0.35, slope * 1.1) > 0.7 && runwayDistance(runway, x, z) > CLEAR && !field.isWater(x, z);
}

/**
 * Ground painted per pixel from the position in the world: fields, woods, rock, shore and water. No vertex colours,
 * so the edges stay smooth at every level of detail. The heights come from textures, see quadtree.ts. M3 swaps the invented fields and woods for real land use.
 */
export function terrainMaterial(runway: Runway, cache: TileCache, origin: THREE.Vector3) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff }), r = runway.spec;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, skyUniforms, {
      uHeights: { value: cache.heights },
      uSurface: { value: cache.surface },
      uOrigin: { value: origin },
      uPoints: { value: cache.n },
      uRunway: { value: new THREE.Vector4(r.x, r.z, runway.dx, runway.dz) },
      uHalf: { value: r.length / 2 },
      uWide: { value: r.width / 2 },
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
        uniform mediump sampler2DArray uSurface; uniform vec4 uRunway; uniform float uHalf; uniform float uWide; uniform float uTime;
        ${NOISE_GLSL} ${SKY_GLSL}
        float gWater; vec3 gUp;
        float forest(vec2 p, float slope, float high, float px) {
          vec2 d = p - uRunway.xy;
          float along = dot(d, uRunway.zw), across = -d.x * uRunway.w + d.y * uRunway.z;
          float clear = length(vec2(max(0.0, abs(along) - uHalf), across));
          float n = vnoise(p / 420.0) * 0.62 + mix(vnoise(p / 130.0), 0.5, smoothstep(60.0, 170.0, px)) * 0.28 + mix(vnoise(p / 34.0), 0.5, smoothstep(12.0, 34.0, px)) * 0.1 + min(0.35, slope * 1.1) - max(0.0, (high - 1450.0) / 900.0);
          float soft = 0.01 + 0.13 * smoothstep(40.0, 260.0, px);
          return smoothstep(0.7 - soft, 0.7 + soft, n) * (1.0 - smoothstep(0.95, 1.3, slope)) * smoothstep(${CLEAR - 15}.0, ${CLEAR + 15}.0, clear);
        }
        vec3 meadow(float k) {
          // linear colours: fresh grass, hay, corn, wheat, rape
          vec3 a = vec3(0.145, 0.300, 0.055), b = vec3(0.225, 0.385, 0.075), c = vec3(0.105, 0.235, 0.050), d = vec3(0.420, 0.400, 0.130), e = vec3(0.560, 0.430, 0.170);
          return k < 0.32 ? a : k < 0.58 ? b : k < 0.76 ? c : k < 0.9 ? d : e;
        }
        vec3 ground(vec2 p, float slope, float dist, float high, float px) {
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
          // where a pixel covers a whole field only the average is left, otherwise the distance flickers
          c = mix(c, vec3(0.215, 0.310, 0.082), smoothstep(35.0, 150.0, px));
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
          float wood = forest(p, slope, high, px);
          vec3 trees = vec3(0.030, 0.092, 0.030) * (0.55 + 0.6 * vnoise(p / 9.0) + 0.55 * vnoise(p / 75.0));
          c = mix(c, trees, wood);
          // up in the mountains: pastures without fields, then rock, and snow above 2700 m
          float alp = smoothstep(1050.0, 1500.0, high + 160.0 * (vnoise(p / 300.0) - 0.5));
          c = mix(c, vec3(0.150, 0.235, 0.075) * (0.75 + 0.5 * vnoise(p / 38.0)), alp * (1.0 - wood) * (1.0 - strip));
          float rough = 0.3 * (vnoise(p / 18.0) - 0.5) + 0.25 * (vnoise(p / 90.0) - 0.5), up = clamp((high - 1700.0) / 900.0, 0.0, 1.0);
          float bare = smoothstep(0.92, 1.2, slope + rough + up * 0.75);
          c = mix(c, vec3(0.255, 0.250, 0.235) * (0.62 + 0.45 * vnoise(p / vec2(6.0, 14.0)) + 0.35 * vnoise(vec2(high / 22.0, p.x / 260.0))), bare);
          float snow = smoothstep(2550.0, 2950.0, high + 300.0 * (vnoise(p / 160.0) - 0.5) - slope * 420.0);
          return mix(c, vec3(0.82, 0.87, 0.93), snow);
        }`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', /* glsl */ `vec4 diffuseColor = vec4( diffuse, opacity );
        {
          vec2 p = vWorld.xz;
          float px = max(length(dFdx(p)), length(dFdy(p)));
          vec4 s = mix(texture(uSurface, vOwn), texture(uSurface, vParent), vMorph);
          vec2 tilt = s.xy * 2.0 - 1.0;
          tilt *= step(0.006, length(tilt));
          gUp = normalize(vec3(tilt.x, sqrt(max(0.02, 1.0 - dot(tilt, tilt))), tilt.y));
          float dist = distance(vWorld, cameraPosition), slope = length(gUp.xz) / max(0.1, gUp.y);
          float wet = s.b + (vnoise(p / 11.0) - 0.5) * 0.12;
          gWater = smoothstep(0.47, 0.53, wet);
          vec3 c = ground(p, slope, dist, vWorld.y, px);
          // reeds and a light strip along the shore
          c = mix(c, vec3(0.33, 0.33, 0.17), smoothstep(0.12, 0.45, wet) * 0.7);
          diffuseColor.rgb = mix(c, mix(vec3(0.10, 0.22, 0.20), vec3(0.012, 0.075, 0.115), smoothstep(0.5, 0.95, wet)), gWater);
        }`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(mix(gUp, vec3(0.0, 1.0, 0.0), gWater), 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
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
