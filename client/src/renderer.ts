import * as THREE from 'three';
import { loadPrefs, type GraphicsLevel } from './ui/prefs';

/**
 * Graphics level (main menu; 'auto' = low on phones and tablets, medium elsewhere; concept 7.4):
 * - high: antialiasing, up to 1.5× pixel ratio, finer shadows
 * - medium: antialiasing, 1× pixel ratio, shadows
 * - low: no antialiasing, lower resolution on big screens, no real-time shadows
 * Antialiasing is fixed when the WebGL context is created, so a change of the setting reloads the page.
 */
const pref = loadPrefs().graphics;
const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
export const graphics: Exclude<GraphicsLevel, 'auto'> = pref === 'auto' ? (coarse ? 'low' : 'medium') : pref;
export const lowGraphics = graphics === 'low';

/** One WebGL renderer for the whole app (menus and races; splitscreen uses scissor viewports). */
export const renderer = new THREE.WebGLRenderer({ antialias: !lowGraphics, powerPreference: 'high-performance' });
const basePixelRatio = graphics === 'high' ? Math.min(window.devicePixelRatio, 1.5) : graphics === 'medium' ? 1 : window.innerWidth >= 1400 ? 0.75 : 1;
renderer.setPixelRatio(basePixelRatio);

/** Dynamic resolution: fraction of the graphics level's pixel ratio (0.6..1, see render/renderScale.ts). */
export function setRenderScale(scale: number) {
  renderer.setPixelRatio(basePixelRatio * scale);
}

/** Frame rate the game aims for: phones and the low level 30, everything else 60 (concept M3). */
export const targetFps = lowGraphics ? 30 : 60;
renderer.domElement.id = 'view';
renderer.shadowMap.enabled = !lowGraphics;
// Three.js dropped PCFSoftShadowMap; the levels differ in the resolution of the shadow map (trackView.ts)
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.getElementById('app')!.prepend(renderer.domElement);

/**
 * The canvas fills the page by CSS. Its real size counts, not that of the window: after turning an iPhone Safari
 * reports the old or half-way window size, and the picture would be stretched to the new one.
 */
function resize() {
  const { clientWidth: w, clientHeight: h } = renderer.domElement, now = renderer.getSize(new THREE.Vector2());
  if (w > 0 && h > 0 && (now.x !== w || now.y !== h)) renderer.setSize(w, h, false);
}
new ResizeObserver(resize).observe(renderer.domElement);
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);
resize();

/** width / height of the whole picture */
export function viewAspect() {
  const { clientWidth: w, clientHeight: h } = renderer.domElement;
  return w / Math.max(1, h);
}

export interface Viewport {
  camera: THREE.PerspectiveCamera;
  /** fractions of the canvas: x, y (from top), w, h */
  rect: [number, number, number, number];
  /** called right before this viewport is drawn (move the shadow to its player, fade nearby skiers) */
  before?: () => void;
}

/** The picture divided for n players: two one above the other (flying needs width) or side by side, more in quarters. */
export function layout(n: number, side = false): Viewport['rect'][] {
  if (n <= 1) return [[0, 0, 1, 1]];
  if (n === 2) return side ? [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]] : [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]];
  return [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]].slice(0, n) as Viewport['rect'][];
}

/** An extra picture, 3:2, as a small JPEG. Draws over the canvas, so it has to come before the picture itself. */
export function snapshot(scene: THREE.Scene, camera: THREE.PerspectiveCamera, width = 480) {
  const size = renderer.getSize(new THREE.Vector2()), w = Math.min(size.x, size.y * 1.5, width * 1.5), h = w / 1.5, out = document.createElement('canvas'), k = renderer.getPixelRatio();
  renderer.setScissorTest(true);
  renderer.setViewport(0, size.y - h, w, h);
  renderer.setScissor(0, size.y - h, w, h);
  renderer.render(scene, camera);
  renderer.setScissorTest(false);
  [out.width, out.height] = [width, width / 1.5];
  out.getContext('2d')!.drawImage(renderer.domElement, 0, 0, w * k, h * k, 0, 0, out.width, out.height);
  return out.toDataURL('image/jpeg', 0.85);
}

// the numbers of triangles and calls count all viewports of a picture
renderer.info.autoReset = false;

export function renderViewports(scene: THREE.Scene, views: Viewport[]) {
  renderer.info.reset();
  const size = renderer.getSize(new THREE.Vector2());
  renderer.setScissorTest(true);
  for (const v of views) {
    const [fx, fy, fw, fh] = v.rect;
    const x = fx * size.x, w = fw * size.x, h = fh * size.y;
    const y = size.y - (fy * size.y + h);
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    const aspect = w / h;
    if (Math.abs(v.camera.aspect - aspect) > 1e-3) {
      v.camera.aspect = aspect;
      v.camera.updateProjectionMatrix();
    }
    v.before?.();
    renderer.render(scene, v.camera);
  }
  renderer.setScissorTest(false);
}
