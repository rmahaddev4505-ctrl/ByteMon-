import * as THREE from 'three';

/**
 * Procedural Toy-Plastic PBR Material & Canvas Texture Library
 * Zero external image dependencies — 100% crisp, offline-ready, GPU-friendly.
 */

let _contactShadowTex: THREE.CanvasTexture | null = null;
let _glowSpriteTex: THREE.CanvasTexture | null = null;
let _dustTex: THREE.CanvasTexture | null = null;
let _fireflyTex: THREE.CanvasTexture | null = null;
let _maxAniso = 1;

export function setTextureAnisotropy(maxAnisotropy: number): void {
  _maxAniso = Math.max(1, Math.min(8, maxAnisotropy || 1));
}

export function getContactShadowTexture(): THREE.CanvasTexture {
  if (_contactShadowTex) return _contactShadowTex;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
  g.addColorStop(0, 'rgba(2, 6, 23, 0.72)');
  g.addColorStop(0.55, 'rgba(2, 6, 23, 0.36)');
  g.addColorStop(1, 'rgba(2, 6, 23, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _contactShadowTex = tex;
  return tex;
}

export function getGlowSpriteTexture(): THREE.CanvasTexture {
  if (_glowSpriteTex) return _glowSpriteTex;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  g.addColorStop(0.28, 'rgba(255, 255, 255, 0.48)');
  g.addColorStop(0.65, 'rgba(255, 255, 255, 0.12)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _glowSpriteTex = tex;
  return tex;
}

export function getDustTexture(): THREE.CanvasTexture {
  if (_dustTex) return _dustTex;
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size * 0.48);
  g.addColorStop(0, 'rgba(248, 250, 252, 0.9)');
  g.addColorStop(0.55, 'rgba(226, 232, 240, 0.55)');
  g.addColorStop(1, 'rgba(226, 232, 240, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _dustTex = tex;
  return tex;
}

export function getFireflyTexture(): THREE.CanvasTexture {
  if (_fireflyTex) return _fireflyTex;
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size * 0.46);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.32, 'rgba(255, 255, 255, 0.72)');
  g.addColorStop(0.7, 'rgba(255, 255, 255, 0.14)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _fireflyTex = tex;
  return tex;
}

/**
 * Generates paired procedural tileable albedo + bump CanvasTextures
 * for polished vinyl/toy-plastic plaza tiles and roads.
 */
export function makePlazaTextures(
  hexBg: string,
  hexAccent: string,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;

  // Color albedo canvas
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  ctx.fillStyle = hexBg;
  ctx.fillRect(0, 0, size, size);

  // Subtle rounded inner tile sheen (toy plaza bevel feel)
  const step = 64;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const alt = ((x / step + y / step) % 2) === 0;
      ctx.fillStyle = alt ? 'rgba(255,255,255,0.045)' : 'rgba(2,6,23,0.05)';
      ctx.beginPath();
      ctx.roundRect(x + 3, y + 3, step - 6, step - 6, 10);
      ctx.fill();

      // Subtle corner rivets / studs inspired by stylized toy blocks
      ctx.fillStyle = hexAccent;
      ctx.globalAlpha = 0.18;
      ctx.beginPath();
      ctx.arc(x + 12, y + 12, 2.2, 0, Math.PI * 2);
      ctx.arc(x + step - 12, y + 12, 2.2, 0, Math.PI * 2);
      ctx.arc(x + 12, y + step - 12, 2.2, 0, Math.PI * 2);
      ctx.arc(x + step - 12, y + step - 12, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  // Crisp glowing mortar seams
  ctx.strokeStyle = hexAccent;
  ctx.globalAlpha = 0.3;
  ctx.lineWidth = 2;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Fine tactile grain speckle
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let i = 0; i < 320; i++) {
    const gx = (i * 73) % size;
    const gy = (i * 139) % size;
    ctx.fillRect(gx, gy, 2, 2);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 6);
  map.anisotropy = _maxAniso;

  // Matching grayscale bump canvas (linear space)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      bCtx.fillStyle = '#dcdcdc';
      bCtx.beginPath();
      bCtx.roundRect(x + 4, y + 4, step - 8, step - 8, 10);
      bCtx.fill();
      bCtx.fillStyle = '#f8f8f8';
      bCtx.beginPath();
      bCtx.arc(x + 12, y + 12, 2.5, 0, Math.PI * 2);
      bCtx.arc(x + step - 12, y + 12, 2.5, 0, Math.PI * 2);
      bCtx.arc(x + 12, y + step - 12, 2.5, 0, Math.PI * 2);
      bCtx.arc(x + step - 12, y + step - 12, 2.5, 0, Math.PI * 2);
      bCtx.fill();
    }
  }
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(6, 6);
  bumpMap.anisotropy = _maxAniso;

  return { map, bumpMap };
}

/**
 * Generates a subtle tactile chevron/panel road texture for connecting bridges.
 */
export function makeRoadTextures(hexAccent: string): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#253247';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = hexAccent;
  ctx.globalAlpha = 0.42;
  ctx.fillRect(6, 0, 10, size);
  ctx.fillRect(size - 16, 0, 10, size);
  ctx.globalAlpha = 0.5;
  ctx.fillRect(size / 2 - 4, 18, 8, 34);
  ctx.fillRect(size / 2 - 4, 82, 8, 34);
  ctx.globalAlpha = 1;

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 5);
  map.anisotropy = _maxAniso;

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bCtx = b.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#e0e0e0';
  bCtx.fillRect(6, 0, 10, size);
  bCtx.fillRect(size - 16, 0, 10, size);
  bCtx.fillStyle = '#505050';
  bCtx.fillRect(0, 0, size, 4);
  bCtx.fillRect(0, size / 2, size, 4);
  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1, 5);
  bumpMap.anisotropy = _maxAniso;

  return { map, bumpMap };
}

/** Polished vinyl / toy-plastic standard material for terrain, paths, architecture */
export function createVinylMat(
  color: THREE.ColorRepresentation,
  opts?: {
    roughness?: number;
    metalness?: number;
    emissive?: THREE.ColorRepresentation;
    emissiveIntensity?: number;
    map?: THREE.Texture;
    bumpMap?: THREE.Texture;
    bumpScale?: number;
    envMapIntensity?: number;
  },
): THREE.MeshStandardMaterial {
  const params: THREE.MeshStandardMaterialParameters = {
    color,
    roughness: opts?.roughness ?? 0.36,
    metalness: opts?.metalness ?? 0.09,
    emissive: opts?.emissive ?? 0x000000,
    emissiveIntensity: opts?.emissiveIntensity ?? 0,
    envMapIntensity: opts?.envMapIntensity ?? 0.85,
  };
  if (opts?.map) params.map = opts.map;
  if (opts?.bumpMap) {
    params.bumpMap = opts.bumpMap;
    params.bumpScale = opts?.bumpScale ?? 0.04;
  }
  return new THREE.MeshStandardMaterial(params);
}

/** Glossy toy-figurine clearcoat material for player avatar, ByteMon, collectibles */
export function createFigurineMat(
  color: THREE.ColorRepresentation,
  opts?: {
    roughness?: number;
    metalness?: number;
    clearcoat?: number;
    clearcoatRoughness?: number;
    emissive?: THREE.ColorRepresentation;
    emissiveIntensity?: number;
    envMapIntensity?: number;
  },
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: opts?.roughness ?? 0.32,
    metalness: opts?.metalness ?? 0.12,
    clearcoat: opts?.clearcoat ?? 0.62,
    clearcoatRoughness: opts?.clearcoatRoughness ?? 0.18,
    emissive: opts?.emissive ?? 0x000000,
    emissiveIntensity: opts?.emissiveIntensity ?? 0,
    envMapIntensity: opts?.envMapIntensity ?? 0.95,
  });
}

/** Soft radial grounded contact shadow disc (never harsh black circle) */
export function createContactShadow(radius: number, opacity = 0.62): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2.1, radius * 2.1), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.025;
  mesh.renderOrder = 1;
  return mesh;
}

/** Soft additive radial bloom-halo sprite for glowing portals, cores, and lamps */
export function createGlowSprite(color: THREE.ColorRepresentation, scale: number, opacity = 0.45): THREE.Sprite {
  const mat = new THREE.SpriteMaterial({
    map: getGlowSpriteTexture(),
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: true,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  sprite.userData = { baseOpacity: opacity, baseScale: scale, isBloomGlow: true };
  return sprite;
}
