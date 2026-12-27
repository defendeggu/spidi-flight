import * as THREE from 'three';

/** Name above an aircraft, always the same size on the screen. */
export function nameTag(text: string, colour: string) {
  const el = document.createElement('canvas'), g = el.getContext('2d')!, font = 'bold 40px Verdana, sans-serif';
  g.font = font;
  el.width = Math.ceil(g.measureText(text).width) + 40;
  el.height = 60;
  g.font = font;
  g.fillStyle = colour;
  g.beginPath();
  g.roundRect(0, 0, el.width, el.height, 14);
  g.fill();
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.fillText(text, 20, 32);
  const map = new THREE.CanvasTexture(el);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, sizeAttenuation: false, fog: false, transparent: true }));
  const h = 0.036;
  s.scale.set((h * el.width) / el.height, h, 1);
  s.position.y = 3.2;
  s.renderOrder = 10;
  return s;
}

export function dropTag(s: THREE.Sprite) {
  s.removeFromParent();
  s.material.map?.dispose();
  s.material.dispose();
}
