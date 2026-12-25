import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BIOMES, BIOME_LIST } from '../data/worldData';
import type { BiomeConfig, BiomeId } from '../types';
import {
  createContactShadow,
  createFigurineMat,
  createGlowSprite,
  createVinylMat,
  getDustTexture,
  getFireflyTexture,
  makePlazaTextures,
  makeRoadTextures,
} from './materials';

export interface PortalEntry {
  targetBiome: BiomeId;
  position: THREE.Vector3;
  ring: THREE.Mesh;
  glowSprite: THREE.Sprite;
  hitTarget: THREE.Mesh;
  light?: THREE.PointLight;
}

export interface PlayerRig {
  root: THREE.Group;
  body: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  shadow: THREE.Mesh;
}

export interface SkyDomeController {
  mesh: THREE.Mesh;
  updateColors: (top: THREE.Color, horizon: THREE.Color, bottom: THREE.Color) => void;
}

export interface SwayingTreesController {
  trunks: THREE.InstancedMesh;
  canopies: THREE.InstancedMesh;
  update: (time: number) => void;
}

export interface DustParticlePool {
  points: THREE.Points;
  spawnBurst: (origin: THREE.Vector3, count?: number, upward?: boolean) => void;
  update: (dt: number) => void;
}

const _tmpMatrix = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpPos = new THREE.Vector3();
const _tmpScale = new THREE.Vector3();
const _tmpColor = new THREE.Color();

/**
 * Smooth vertex-colored Sky Dome (works identically on both WebGL2 and WebGPU with zero GLSL issues).
 */
export function buildGradientSkyDome(): SkyDomeController {
  const geo = new THREE.SphereGeometry(195, 32, 20);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const vertCount = pos.count;
  const colors = new Float32Array(vertCount * 3);
  const heights = new Float32Array(vertCount);
  for (let i = 0; i < vertCount; i++) {
    heights[i] = pos.getY(i) / 195; // -1..+1
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sky-dome';
  mesh.renderOrder = -10;

  const updateColors = (top: THREE.Color, horizon: THREE.Color, bottom: THREE.Color) => {
    const colAttr = geo.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < vertCount; i++) {
      const h = heights[i];
      if (h >= 0) {
        const t = Math.pow(Math.min(1, h * 1.45), 0.72);
        _tmpColor.copy(horizon).lerp(top, t);
      } else {
        const t = Math.min(1, Math.abs(h) * 2.1);
        _tmpColor.copy(horizon).lerp(bottom, t);
      }
      colAttr.setXYZ(i, _tmpColor.r, _tmpColor.g, _tmpColor.b);
    }
    colAttr.needsUpdate = true;
  };

  return { mesh, updateColors };
}

/**
 * Expressive chibi / R15-inspired "Roblox-Plus" Avatar with rounded limbs,
 * glossy clearcoat figurine finish, sneakers, hoodie, headphones, visor & articulated pivots.
 */
export function buildPlayerRig(): PlayerRig {
  const root = new THREE.Group();
  root.name = 'player-avatar';
  const body = new THREE.Group();

  const jacketMat = createFigurineMat(0x38bdf8, { roughness: 0.3, metalness: 0.08, clearcoat: 0.65, clearcoatRoughness: 0.18 });
  const jacketTrimMat = createFigurineMat(0xe0f2fe, { roughness: 0.35, metalness: 0.06, clearcoat: 0.5 });
  const pantsMat = createVinylMat(0x1e293b, { roughness: 0.44, metalness: 0.08 });
  const shoeMat = createFigurineMat(0xf8fafc, { roughness: 0.28, metalness: 0.05, clearcoat: 0.7 });
  const shoeSoleMat = createVinylMat(0xf59e0b, { roughness: 0.42, metalness: 0.06 });
  const skinMat = createFigurineMat(0xfde2c4, { roughness: 0.42, metalness: 0.0, clearcoat: 0.35, clearcoatRoughness: 0.35 });
  const packMat = createFigurineMat(0xf59e0b, { roughness: 0.28, metalness: 0.18, clearcoat: 0.72, clearcoatRoughness: 0.16 });
  const hairMat = createVinylMat(0x1e293b, { roughness: 0.45, metalness: 0.1 });
  const visorMat = createFigurineMat(0x0f172a, {
    emissive: 0x38bdf8,
    emissiveIntensity: 0.9,
    roughness: 0.12,
    metalness: 0.75,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });

  // Hip-pivoted rounded legs with chunky toy sneakers
  const buildLeg = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.18, 0.66, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.32, 8, 14), pantsMat);
    thigh.position.y = -0.25;
    thigh.castShadow = true;
    const shoe = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.16, 0.34, 3, 0.06), shoeMat);
    shoe.position.set(0, -0.54, -0.05);
    shoe.castShadow = true;
    const sole = new THREE.Mesh(new RoundedBoxGeometry(0.25, 0.06, 0.36, 2, 0.025), shoeSoleMat);
    sole.position.set(0, -0.62, -0.05);
    pivot.add(thigh, shoe, sole);
    return pivot;
  };
  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  // Breathing upper torso group
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.66, 0);

  const torso = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.68, 0.44, 3, 0.14), jacketMat);
  torso.position.y = 0.34;
  torso.castShadow = true;
  torso.receiveShadow = true;

  const pouch = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.22, 0.1, 2, 0.04), jacketTrimMat);
  pouch.position.set(0, 0.2, -0.2);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.065, 10, 22), jacketTrimMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.67, 0);

  const pack = new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.48, 0.26, 3, 0.09), packMat);
  pack.position.set(0, 0.36, 0.28);
  pack.castShadow = true;
  const packStrip = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.07, 0.05, 2, 0.02), visorMat);
  packStrip.position.set(0, 0.46, 0.41);

  // Shoulder-pivoted rounded arms with sphere hands
  const buildArm = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.44, 0.56, 0);
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.34, 8, 14), jacketMat);
    sleeve.position.y = -0.22;
    sleeve.castShadow = true;
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.112, 0.07, 14), jacketTrimMat);
    cuff.position.y = -0.4;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 12), skinMat);
    hand.position.y = -0.49;
    hand.castShadow = true;
    pivot.add(sleeve, cuff, hand);
    return pivot;
  };
  const armL = buildArm(-1);
  const armR = buildArm(1);

  // Expressive chibi head with sculpted hair cap, cyber visor & studio headphones
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.96, 0);

  const head = new THREE.Mesh(new RoundedBoxGeometry(0.58, 0.52, 0.52, 4, 0.2), skinMat);
  head.castShadow = true;

  const hairCap = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.28, 0.56, 4, 0.12), hairMat);
  hairCap.position.set(0, 0.18, 0.03);
  hairCap.castShadow = true;

  const bang = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.28, 6, 12), hairMat);
  bang.rotation.z = Math.PI * 0.42;
  bang.position.set(-0.08, 0.22, -0.22);

  const visor = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.16, 0.12, 3, 0.05), visorMat);
  visor.position.set(0, 0.03, -0.23);

  const eyeGeo = new THREE.SphereGeometry(0.035, 10, 10);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.12, 0.03, -0.29);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.12;

  const phoneGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.07, 16);
  const phoneL = new THREE.Mesh(phoneGeo, packMat);
  phoneL.rotation.z = Math.PI / 2;
  phoneL.position.set(-0.32, 0.02, 0);
  const phoneR = phoneL.clone();
  phoneR.position.x = 0.32;

  const headBand = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.032, 8, 22, Math.PI), packMat);
  headBand.position.set(0, 0.03, 0);

  headGroup.add(head, hairCap, bang, visor, eyeL, eyeR, phoneL, phoneR, headBand);
  torsoGroup.add(torso, pouch, collar, pack, packStrip, armL, armR, headGroup);
  body.add(legL, legR, torsoGroup);

  const shadow = createContactShadow(0.68, 0.72);
  root.add(body, shadow);

  return { root, body, torsoGroup, headGroup, legL, legR, armL, armR, shadow };
}

function buildPortal(biome: BiomeConfig, position: THREE.Vector3, targetBiome: BiomeId, addLight: boolean): PortalEntry {
  const group = new THREE.Group();
  group.position.copy(position);
  group.lookAt(0, position.y, 0);

  const stoneMat = createVinylMat(0x28354a, { roughness: 0.34, metalness: 0.18 });
  const trimMat = createFigurineMat(biome.accentColor, {
    roughness: 0.25,
    metalness: 0.25,
    clearcoat: 0.75,
    emissive: biome.accentColor,
    emissiveIntensity: 0.35,
  });

  const baseGeo = new RoundedBoxGeometry(0.95, 0.34, 0.95, 3, 0.1);
  const bL = new THREE.Mesh(baseGeo, stoneMat);
  bL.position.set(-1.95, 0.17, 0);
  bL.castShadow = true;
  bL.receiveShadow = true;
  const bR = bL.clone();
  bR.position.x = 1.95;

  const pillarGeo = new RoundedBoxGeometry(0.62, 4.1, 0.62, 3, 0.16);
  const pL = new THREE.Mesh(pillarGeo, stoneMat);
  pL.position.set(-1.95, 2.2, 0);
  pL.castShadow = true;
  pL.receiveShadow = true;
  const pR = pL.clone();
  pR.position.x = 1.95;

  const capGeo = new RoundedBoxGeometry(0.86, 0.28, 0.86, 3, 0.09);
  const cL = new THREE.Mesh(capGeo, trimMat);
  cL.position.set(-1.95, 4.1, 0);
  const cR = cL.clone();
  cR.position.x = 1.95;

  const lintel = new THREE.Mesh(new RoundedBoxGeometry(5.1, 0.62, 0.86, 3, 0.2), stoneMat);
  lintel.position.set(0, 4.35, 0);
  lintel.castShadow = true;
  lintel.receiveShadow = true;

  const archGlow = new THREE.Mesh(new RoundedBoxGeometry(3.4, 0.14, 0.28, 2, 0.06), trimMat);
  archGlow.position.set(0, 4.62, 0);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.52, 0.16, 16, 48),
    createFigurineMat(biome.accentColor, {
      emissive: biome.accentColor,
      emissiveIntensity: 1.35,
      roughness: 0.18,
      metalness: 0.2,
      clearcoat: 0.85,
    }),
  );
  ring.position.set(0, 2.15, 0);

  const veil = new THREE.Mesh(
    new THREE.CircleGeometry(1.4, 32),
    new THREE.MeshBasicMaterial({
      color: biome.accentColor,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  veil.position.set(0, 2.15, 0);

  const glowSprite = createGlowSprite(biome.accentColor, 5.2, 0.36);
  glowSprite.position.set(0, 2.15, 0);

  const hitTarget = new THREE.Mesh(
    new THREE.BoxGeometry(4.0, 4.4, 1.1),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitTarget.position.set(0, 2.1, 0);
  hitTarget.userData = { kind: 'portal', targetBiome };

  group.add(bL, bR, pL, pR, cL, cR, lintel, archGlow, ring, veil, glowSprite, hitTarget);

  let light: THREE.PointLight | undefined;
  if (addLight) {
    light = new THREE.PointLight(biome.accentColor, 7.5, 13, 1.8);
    light.position.set(0, 2.2, 0.6);
    group.add(light);
  }

  return { targetBiome, position, ring, glowSprite, hitTarget, light };
}

function buildBiomeLandmarks(group: THREE.Group, biome: BiomeConfig): void {
  const accentMat = createFigurineMat(biome.accentColor, {
    emissive: biome.accentColor,
    emissiveIntensity: 0.95,
    roughness: 0.2,
    metalness: 0.22,
    clearcoat: 0.78,
  });
  const baseMat = createVinylMat(0x28354a, { roughness: 0.38, metalness: 0.14 });
  const lightTrimMat = createVinylMat(0x475569, { roughness: 0.32, metalness: 0.2 });

  const count = 8;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + 0.35;
    const dist = biome.radius - 2.6;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;

    if (biome.id === 'sql') {
      const crystalPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.68, 0.75),
        new THREE.Vector2(0.55, 2.4),
        new THREE.Vector2(0.0, 3.6 + (i % 2) * 1.1),
      ];
      const crystal = new THREE.Mesh(new THREE.LatheGeometry(crystalPts, 16), accentMat);
      crystal.position.set(x, 0.68, z);
      crystal.castShadow = true;
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.28, 0.72, 20), baseMat);
      plinth.position.set(x, 0.36, z);
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      const halo = createGlowSprite(biome.accentColor, 3.4, 0.24);
      halo.position.set(x, 2.8, z);
      group.add(plinth, crystal, halo);
    } else if (biome.id === 'python') {
      const spirePts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(1.05, 0.0),
        new THREE.Vector2(0.82, 1.8),
        new THREE.Vector2(0.52, 4.2),
        new THREE.Vector2(0.18, 5.8 + (i % 3) * 1.2),
        new THREE.Vector2(0.0, 6.2 + (i % 3) * 1.2),
      ];
      const spire = new THREE.Mesh(new THREE.LatheGeometry(spirePts, 20), baseMat);
      spire.position.set(x, 0, z);
      spire.castShadow = true;
      spire.receiveShadow = true;
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.11, 12, 28), accentMat);
      band.position.set(x, 2.4, z);
      band.rotation.x = Math.PI / 2;
      group.add(spire, band);
    } else if (biome.id === 'web') {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.96, 4.4, 20), baseMat);
      tower.position.set(x, 2.2, z);
      tower.castShadow = true;
      tower.receiveShadow = true;
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 10, 24), lightTrimMat);
      collar.position.set(x, 4.4, z);
      collar.rotation.x = Math.PI / 2;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.54, 20, 16), accentMat);
      bulb.position.set(x, 4.95, z);
      const halo = createGlowSprite(biome.accentColor, 3.0, 0.28);
      halo.position.set(x, 4.95, z);
      group.add(tower, collar, bulb, halo);
    } else if (biome.id === 'java') {
      const battlement = new THREE.Mesh(new RoundedBoxGeometry(2.05, 5.0, 2.05, 3, 0.28), baseMat);
      battlement.position.set(x, 2.5, z);
      battlement.castShadow = true;
      battlement.receiveShadow = true;
      const strip = new THREE.Mesh(new RoundedBoxGeometry(2.16, 0.28, 2.16, 2, 0.1), accentMat);
      strip.position.set(x, 4.25, z);
      const cap = new THREE.Mesh(new RoundedBoxGeometry(1.4, 0.45, 1.4, 2, 0.14), lightTrimMat);
      cap.position.set(x, 5.15, z);
      group.add(battlement, strip, cap);
    } else if (biome.id === 'ai') {
      const obelisk = new THREE.Mesh(new RoundedBoxGeometry(0.95, 6.0, 0.95, 3, 0.2), baseMat);
      obelisk.position.set(x, 3.0, z);
      obelisk.castShadow = true;
      obelisk.receiveShadow = true;
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.52, 20, 16), accentMat);
      core.position.set(x, 6.85, z);
      const halo = createGlowSprite(biome.accentColor, 3.6, 0.34);
      halo.position.set(x, 6.85, z);
      group.add(obelisk, core, halo);
    } else {
      // Hub stylized toy lantern posts
      const post = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 2.8, 8, 14), baseMat);
      post.position.set(x, 1.55, z);
      post.castShadow = true;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.16, 16), lightTrimMat);
      cap.position.set(x, 3.1, z);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 14), accentMat);
      lamp.position.set(x, 3.36, z);
      const halo = createGlowSprite(biome.accentColor, 2.2, 0.28);
      halo.position.set(x, 3.36, z);
      group.add(post, cap, lamp, halo);
    }
  }

  // Hero multi-tiered Academy Monument in the center of Campus Hub
  if (biome.id === 'hub') {
    const mon = new THREE.Group();
    const step1 = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.35, 0.46, 28), baseMat);
    step1.position.y = 0.23;
    step1.castShadow = true;
    step1.receiveShadow = true;
    const trim1 = new THREE.Mesh(new THREE.TorusGeometry(3.84, 0.09, 10, 48), accentMat);
    trim1.rotation.x = Math.PI / 2;
    trim1.position.y = 0.46;

    const step2 = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.75, 0.46, 28), lightTrimMat);
    step2.position.y = 0.69;
    step2.castShadow = true;
    step2.receiveShadow = true;

    const globeCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 28, 20),
      createFigurineMat(0x0ea5e9, {
        emissive: 0x38bdf8,
        emissiveIntensity: 0.72,
        roughness: 0.14,
        metalness: 0.22,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
      }),
    );
    globeCore.position.y = 2.75;
    globeCore.castShadow = true;

    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.09, 12, 48), accentMat);
    ring1.position.y = 2.75;
    ring1.rotation.x = 0.9;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.92, 0.06, 12, 48), createFigurineMat(0xfde047, {
      emissive: 0xf59e0b,
      emissiveIntensity: 0.7,
      roughness: 0.2,
      clearcoat: 0.85,
    }));
    ring2.position.y = 2.75;
    ring2.rotation.set(0.35, 0.8, 0.5);

    const halo = createGlowSprite(0x38bdf8, 5.8, 0.32);
    halo.position.y = 2.75;

    mon.add(step1, trim1, step2, globeCore, ring1, ring2, halo);
    mon.position.set(0, 0, -2.5);
    mon.name = 'hub-monument';
    group.add(mon);
  }
}

/**
 * Stylized swaying lollipop/toy trees using 2 InstancedMesh draw calls (trunks + canopies)
 * with subtle per-instance scale & tint variation and gentle wind sway.
 */
function buildSwayingTrees(): SwayingTreesController {
  interface TreeSeed {
    x: number;
    z: number;
    scale: number;
    phase: number;
    tint: number;
  }
  const seeds: TreeSeed[] = [];
  const paletteByBiome: Record<BiomeId, number[]> = {
    hub: [0x34d399, 0x2dd4bf, 0x60a5fa],
    sql: [0x22d3ee, 0x38bdf8, 0x06b6d4],
    python: [0xf59e0b, 0x34d399, 0xa3e635],
    web: [0xfb7185, 0xfda4af, 0xfbbf24],
    java: [0xf97316, 0xf59e0b, 0x84cc16],
    ai: [0xa78bfa, 0x818cf8, 0xf472b6],
  };

  for (const b of BIOME_LIST) {
    const count = b.id === 'hub' ? 10 : 6;
    const cols = paletteByBiome[b.id];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.14 + (b.id === 'hub' ? 0.2 : 0);
      const r = b.radius - 1.45;
      seeds.push({
        x: b.center.x + Math.cos(a) * r,
        z: b.center.z + Math.sin(a) * r,
        scale: 0.86 + ((i * 37) % 30) / 100, // ±15%
        phase: i * 1.13 + b.center.x * 0.17,
        tint: cols[i % cols.length],
      });
    }
  }

  const trunkGeo = new THREE.CapsuleGeometry(0.18, 1.35, 6, 10);
  const trunkMat = createVinylMat(0x7c5a44, { roughness: 0.44, metalness: 0.04 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, seeds.length);
  trunks.castShadow = true;
  trunks.receiveShadow = true;

  const canopyGeo = new THREE.SphereGeometry(0.95, 16, 12);
  const canopyMat = createFigurineMat(0xffffff, {
    roughness: 0.36,
    metalness: 0.06,
    clearcoat: 0.35,
    clearcoatRoughness: 0.32,
  });
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, seeds.length);
  canopies.castShadow = true;
  canopies.receiveShadow = true;

  seeds.forEach((t, i) => {
    _tmpPos.set(t.x, 0.78 * t.scale, t.z);
    _tmpQuat.identity();
    _tmpScale.setScalar(t.scale);
    _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
    trunks.setMatrixAt(i, _tmpMatrix);

    _tmpColor.setHex(t.tint);
    canopies.setColorAt(i, _tmpColor);
  });
  trunks.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();

  const update = (time: number) => {
    for (let i = 0; i < seeds.length; i++) {
      const t = seeds[i];
      const swayX = Math.sin(time * 1.35 + t.phase) * 0.085;
      const swayZ = Math.cos(time * 1.05 + t.phase * 0.7) * 0.065;
      _tmpPos.set(t.x + swayX * 1.4, 2.05 * t.scale, t.z + swayZ * 1.4);
      _tmpEuler.set(swayZ, t.phase, -swayX);
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.set(t.scale * 1.04, t.scale * 0.96, t.scale * 1.04);
      _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
      canopies.setMatrixAt(i, _tmpMatrix);
    }
    canopies.instanceMatrix.needsUpdate = true;
  };
  update(0);
  canopies.frustumCulled = false;

  return { trunks, canopies, update };
}

/** Pre-allocated sprint / jump puff dust pool (zero GC per frame) */
export function buildDustPool(maxCount = 48): DustParticlePool {
  const positions = new Float32Array(maxCount * 3);
  const vel = new Float32Array(maxCount * 3);
  const life = new Float32Array(maxCount);
  let cursor = 0;

  for (let i = 0; i < maxCount; i++) {
    positions[i * 3 + 1] = -999;
    life[i] = 0;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    map: getDustTexture(),
    size: 0.75,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    color: 0xf1f5f9,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  const spawnBurst = (origin: THREE.Vector3, count = 2, upward = false) => {
    for (let k = 0; k < count; k++) {
      const i = cursor;
      cursor = (cursor + 1) % maxCount;
      const a = Math.random() * Math.PI * 2;
      positions[i * 3] = origin.x + Math.cos(a) * 0.22;
      positions[i * 3 + 1] = origin.y + 0.12;
      positions[i * 3 + 2] = origin.z + Math.sin(a) * 0.22;
      vel[i * 3] = Math.cos(a) * (upward ? 1.8 : 0.75);
      vel[i * 3 + 1] = upward ? 1.5 + Math.random() * 0.8 : 0.6 + Math.random() * 0.5;
      vel[i * 3 + 2] = Math.sin(a) * (upward ? 1.8 : 0.75);
      life[i] = 0.45 + Math.random() * 0.25;
    }
    geo.attributes.position.needsUpdate = true;
  };

  const update = (dt: number) => {
    let dirty = false;
    for (let i = 0; i < maxCount; i++) {
      if (life[i] <= 0) continue;
      dirty = true;
      life[i] -= dt;
      if (life[i] <= 0) {
        positions[i * 3 + 1] = -999;
        continue;
      }
      positions[i * 3] += vel[i * 3] * dt;
      positions[i * 3 + 1] += vel[i * 3 + 1] * dt;
      positions[i * 3 + 2] += vel[i * 3 + 2] * dt;
      vel[i * 3 + 1] *= 0.94;
    }
    if (dirty) geo.attributes.position.needsUpdate = true;
  };

  return { points, spawnBurst, update };
}

export function buildEntireWorld(): {
  worldGroup: THREE.Group;
  portals: PortalEntry[];
  portalMeshes: THREE.Object3D[];
  groundMeshes: THREE.Object3D[];
  particles: THREE.Points;
  trees: SwayingTreesController;
  skyDome: SkyDomeController;
  dust: DustParticlePool;
  glowSprites: THREE.Sprite[];
  hubGlobe?: THREE.Object3D;
} {
  const worldGroup = new THREE.Group();
  worldGroup.name = 'bytemon-world';
  const groundMeshes: THREE.Object3D[] = [];
  const glowSprites: THREE.Sprite[] = [];

  const skyDome = buildGradientSkyDome();
  const startBiome = BIOMES.hub;
  skyDome.updateColors(
    new THREE.Color(startBiome.skyTop),
    new THREE.Color(startBiome.skyHorizon),
    new THREE.Color(startBiome.fogColor).multiplyScalar(0.55),
  );
  worldGroup.add(skyDome.mesh);

  // Extended smooth sea/horizon plane so the world never sits over a stark void
  const seaMat = createVinylMat(0x0c182c, { roughness: 0.42, metalness: 0.14 });
  const basePlane = new THREE.Mesh(new THREE.PlaneGeometry(340, 340), seaMat);
  basePlane.rotation.x = -Math.PI / 2;
  basePlane.position.y = -2.4;
  basePlane.receiveShadow = true;
  worldGroup.add(basePlane);

  const portals: PortalEntry[] = [];
  const portalMeshes: THREE.Object3D[] = [];
  let hubGlobe: THREE.Object3D | undefined;

  for (const biome of BIOME_LIST) {
    const bgHex = '#' + biome.groundColor.toString(16).padStart(6, '0');
    const { map: floorMap, bumpMap: floorBump } = makePlazaTextures(bgHex, biome.accentHex);

    const island = new THREE.Group();
    island.position.set(biome.center.x, 0, biome.center.z);
    island.name = `biome-${biome.id}`;

    // Smooth polished toy-plastic deck
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(biome.radius, biome.radius + 1.2, 0.75, 40),
      createVinylMat(0xffffff, {
        map: floorMap,
        bumpMap: floorBump,
        bumpScale: 0.06,
        roughness: 0.38,
        metalness: 0.08,
      }),
    );
    deck.position.y = -0.375;
    deck.receiveShadow = true;
    deck.userData = { kind: 'ground', biomeId: biome.id };
    groundMeshes.push(deck);
    island.add(deck);

    // Sculpted tapered rocky underside cone so islands look grounded like toy sky-dioramas
    const underCone = new THREE.Mesh(
      new THREE.CylinderGeometry(biome.radius + 0.9, biome.radius * 0.42, 4.8, 28),
      createVinylMat(0x1b273b, { roughness: 0.45, metalness: 0.06 }),
    );
    underCone.position.y = -3.1;
    island.add(underCone);

    // Smooth rounded glowing outer curb ring
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(biome.radius, 0.28, 14, 56),
      createFigurineMat(biome.accentColor, {
        emissive: biome.accentColor,
        emissiveIntensity: 0.58,
        roughness: 0.24,
        metalness: 0.2,
        clearcoat: 0.75,
      }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.04;
    island.add(rim);

    buildBiomeLandmarks(island, biome);
    if (biome.id === 'hub') {
      hubGlobe = island.getObjectByName('hub-monument');
    }

    // Return portal on west rim of outer biomes so it never blocks the trailing camera
    if (biome.id !== 'hub') {
      const returnPortal = buildPortal(BIOMES.hub, new THREE.Vector3(-(biome.radius - 3.8), 0, 2.5), 'hub', false);
      island.add(returnPortal.ring.parent!);
      portals.push(returnPortal);
      portalMeshes.push(returnPortal.hitTarget);
      glowSprites.push(returnPortal.glowSprite);
    }

    // Collect landmark glow sprites for High-mode bloom toggle
    island.traverse((o) => {
      if ((o as THREE.Sprite).isSprite && o.userData?.isBloomGlow) {
        glowSprites.push(o as THREE.Sprite);
      }
    });

    worldGroup.add(island);
  }

  // Add the 5 outward biome portals inside Campus Hub (with biome-colored point lights!)
  for (const biome of BIOME_LIST) {
    if (biome.id === 'hub' || !biome.portalPos) continue;
    const pos = new THREE.Vector3(biome.portalPos.x, 0, biome.portalPos.z);
    const portal = buildPortal(biome, pos, biome.id, true);
    worldGroup.add(portal.ring.parent!);
    portals.push(portal);
    portalMeshes.push(portal.hitTarget);
    glowSprites.push(portal.glowSprite);

    // Tactile beveled rounded connecting pathway bridges
    const start = new THREE.Vector3(biome.portalPos.x, -0.02, biome.portalPos.z);
    const end = new THREE.Vector3(biome.center.x, -0.02, biome.center.z);
    const mid = start.clone().lerp(end, 0.5);
    const len = start.distanceTo(end);
    const { map: roadMap, bumpMap: roadBump } = makeRoadTextures(biome.accentHex);
    const pathMesh = new THREE.Mesh(
      new RoundedBoxGeometry(2.1, 0.24, len, 2, 0.08),
      createVinylMat(0xffffff, {
        map: roadMap,
        bumpMap: roadBump,
        bumpScale: 0.05,
        roughness: 0.36,
        metalness: 0.1,
      }),
    );
    pathMesh.position.copy(mid);
    pathMesh.lookAt(end);
    pathMesh.receiveShadow = true;
    worldGroup.add(pathMesh);
  }

  // Instanced smooth stylized swaying trees across all biomes (2 draw calls total!)
  const trees = buildSwayingTrees();
  worldGroup.add(trees.trunks, trees.canopies);

  // Instanced smooth rounded outer floating horizon monoliths (1 draw call)
  const instCount = 44;
  const instGeo = new THREE.CapsuleGeometry(0.95, 4.2, 8, 12);
  const instMat = createVinylMat(0x2d3f5a, {
    emissive: 0x1e293b,
    emissiveIntensity: 0.35,
    roughness: 0.38,
    metalness: 0.16,
  });
  const instMesh = new THREE.InstancedMesh(instGeo, instMat, instCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < instCount; i++) {
    const a = (i / instCount) * Math.PI * 2;
    const rad = 58 + (i % 4) * 10;
    dummy.position.set(Math.cos(a) * rad, 2.2 + (i % 5) * 2.1, Math.sin(a) * rad);
    dummy.scale.set(1.1 + (i % 3) * 0.2, 1.0 + (i % 4) * 0.35, 1.1 + (i % 3) * 0.2);
    dummy.rotation.set(0, a, 0);
    dummy.updateMatrix();
    instMesh.setMatrixAt(i, dummy.matrix);
  }
  instMesh.instanceMatrix.needsUpdate = true;
  instMesh.computeBoundingSphere();
  worldGroup.add(instMesh);

  // Soft glowing drifting biome fireflies / code-motes
  const pCount = 260;
  const positions = new Float32Array(pCount * 3);
  const colors = new Float32Array(pCount * 3);
  const palette = [0x38bdf8, 0xf59e0b, 0xfb7185, 0x34d399, 0xa78bfa, 0xfde047];
  const col = new THREE.Color();
  for (let i = 0; i < pCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 124;
    positions[i * 3 + 1] = 1.0 + Math.random() * 14;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 114;
    col.setHex(palette[i % palette.length]);
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const particles = new THREE.Points(
    pGeo,
    new THREE.PointsMaterial({
      map: getFireflyTexture(),
      size: 0.72,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  worldGroup.add(particles);

  const dust = buildDustPool(48);
  worldGroup.add(dust.points);

  return { worldGroup, portals, portalMeshes, groundMeshes, particles, trees, skyDome, dust, glowSprites, hubGlobe };
}
