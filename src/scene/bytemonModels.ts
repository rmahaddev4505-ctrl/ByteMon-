import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ByteMonSpec } from '../types';
import { createContactShadow, createFigurineMat, createGlowSprite, createVinylMat } from './materials';

export interface AnimatedCreature {
  id: string;
  spec: ByteMonSpec;
  root: THREE.Group;
  body: THREE.Group;
  ringA?: THREE.Object3D;
  ringB?: THREE.Object3D;
  glowSprite: THREE.Sprite;
  baseY: number;
  phase: number;
  hitTarget: THREE.Mesh;
  statusHalo: THREE.Mesh;
}

function enableShadows(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      if (m.material && (m.material as THREE.Material).transparent === false) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    }
  });
}

function addExpressiveEyes(parent: THREE.Group, y: number, z: number, spacing: number, color: string): void {
  const eyeGeo = new THREE.CapsuleGeometry(0.055, 0.06, 6, 12);
  const eyeMat = createFigurineMat(color, {
    emissive: color,
    emissiveIntensity: 1.55,
    roughness: 0.16,
    metalness: 0.05,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
  });
  const shineGeo = new THREE.SphereGeometry(0.025, 8, 8);
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  const left = new THREE.Mesh(eyeGeo, eyeMat);
  left.position.set(-spacing, y, z);
  const lShine = new THREE.Mesh(shineGeo, shineMat);
  lShine.position.set(-spacing + 0.02, y + 0.035, z + 0.048);

  const right = new THREE.Mesh(eyeGeo, eyeMat);
  right.position.set(spacing, y, z);
  const rShine = new THREE.Mesh(shineGeo, shineMat);
  rShine.position.set(spacing + 0.02, y + 0.035, z + 0.048);

  parent.add(left, lShine, right, rShine);
}

/**
 * Builds stylized smooth "Roblox-Plus" toy-plastic PBR ByteMon figurines
 * using beveled RoundedBoxGeometry, CapsuleGeometry, LatheGeometry, and smooth spheres
 * with glossy clearcoat finishes, soft radial contact shadows, and additive glow auras.
 */
export function buildByteMonModel(spec: ByteMonSpec, isCaptured: boolean): AnimatedCreature {
  const root = new THREE.Group();
  root.name = `bytemon-${spec.id}`;
  const body = new THREE.Group();
  body.name = `${spec.id}-body`;

  const primary = new THREE.Color(spec.primaryColor);
  const secondary = new THREE.Color(spec.secondaryColor);
  const accent = new THREE.Color(spec.accentColor);

  // Glossy figurine clearcoat finish on hero creature parts
  const matteVinyl = createVinylMat(secondary, {
    roughness: 0.42,
    metalness: 0.08,
  });
  const armorFigurine = createFigurineMat(primary, {
    roughness: 0.28,
    metalness: 0.16,
    clearcoat: 0.68,
    clearcoatRoughness: 0.16,
  });
  const glowMat = createFigurineMat(accent, {
    emissive: accent,
    emissiveIntensity: 1.25,
    roughness: 0.18,
    metalness: 0.1,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
  });
  const obsidianGloss = createFigurineMat(0x162033, {
    roughness: 0.24,
    metalness: 0.55,
    clearcoat: 0.72,
    clearcoatRoughness: 0.14,
  });

  const scale = spec.rarity === 'boss' ? 1.55 : spec.rarity === 'gym' ? 1.28 : spec.rarity === 'elite' ? 1.08 : 0.98;
  let ringA: THREE.Object3D | undefined;
  let ringB: THREE.Object3D | undefined;

  if (spec.archetype === 'vault' || spec.archetype === 'crystal' || spec.archetype === 'tablet') {
    // Smooth PostgreSQL Cyber-Golem figurine: glossy obsidian core + clearcoat crystal rings
    const lathePts = [
      new THREE.Vector2(0.0, -0.62),
      new THREE.Vector2(0.46, -0.45),
      new THREE.Vector2(0.68, -0.05),
      new THREE.Vector2(0.62, 0.35),
      new THREE.Vector2(0.36, 0.6),
      new THREE.Vector2(0.0, 0.66),
    ];
    const core = new THREE.Mesh(new THREE.LatheGeometry(lathePts, 20), obsidianGloss);
    core.position.y = 1.15;
    body.add(core);

    const torsoGem = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 14), glowMat);
    torsoGem.scale.set(0.9, 1.15, 0.65);
    torsoGem.position.set(0, 1.18, 0.56);
    body.add(torsoGem);

    const shoulderGeo = new THREE.SphereGeometry(0.38, 18, 14);
    const shL = new THREE.Mesh(shoulderGeo, matteVinyl);
    shL.position.set(-0.78, 1.48, 0);
    shL.scale.set(0.95, 1.1, 0.85);
    const shR = shL.clone();
    shR.position.x = 0.78;
    body.add(shL, shR);

    const head = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.5, 0.58, 3, 0.14), matteVinyl);
    head.position.set(0, 1.98, 0.05);
    body.add(head);

    const visor = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.22, 0.1, 2, 0.04), obsidianGloss);
    visor.position.set(0, 2.0, 0.32);
    body.add(visor);
    addExpressiveEyes(body, 2.0, 0.37, 0.14, spec.primaryColor);

    const hornGeo = new THREE.CapsuleGeometry(0.08, 0.26, 6, 12);
    const hornL = new THREE.Mesh(hornGeo, armorFigurine);
    hornL.position.set(-0.26, 2.34, 0);
    hornL.rotation.z = 0.32;
    const hornR = hornL.clone();
    hornR.position.x = 0.26;
    hornR.rotation.z = -0.32;
    body.add(hornL, hornR);

    const legGeo = new THREE.CapsuleGeometry(0.18, 0.34, 8, 14);
    const legL = new THREE.Mesh(legGeo, obsidianGloss);
    legL.position.set(-0.34, 0.35, 0);
    const legR = legL.clone();
    legR.position.x = 0.34;
    body.add(legL, legR);

    ringA = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.055, 12, 44), armorFigurine);
    ringA.position.y = 1.25;
    ringA.rotation.x = Math.PI * 0.42;
    ringB = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.038, 12, 44), glowMat);
    ringB.position.y = 1.25;
    ringB.rotation.set(0.65, 0.4, 0.5);
    body.add(ringA, ringB);
  } else if (spec.archetype === 'overlord') {
    // Final Boss: Smooth Glossy Holographic AI Dragon
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.84, 24, 18), obsidianGloss);
    chest.scale.set(1.05, 1.15, 0.92);
    chest.position.y = 1.42;
    body.add(chest);

    const heartCore = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 14), glowMat);
    heartCore.position.set(0, 1.48, 0.72);
    body.add(heartCore);

    const head = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.58, 0.88, 3, 0.16), armorFigurine);
    head.position.set(0, 2.46, 0.42);
    body.add(head);
    addExpressiveEyes(body, 2.48, 0.84, 0.18, '#fde047');

    const crownGeo = new THREE.CapsuleGeometry(0.08, 0.42, 6, 12);
    const cL = new THREE.Mesh(crownGeo, glowMat);
    cL.position.set(-0.28, 2.9, 0.25);
    cL.rotation.set(-0.3, 0, 0.25);
    const cR = cL.clone();
    cR.position.x = 0.28;
    cR.rotation.z = -0.25;
    body.add(cL, cR);

    const wingGeo = new RoundedBoxGeometry(1.65, 0.14, 0.86, 3, 0.06);
    const wingL = new THREE.Mesh(wingGeo, armorFigurine);
    wingL.position.set(-1.38, 2.02, -0.2);
    wingL.rotation.set(0.28, 0.22, 0.46);
    const wingR = wingL.clone();
    wingR.position.x = 1.38;
    wingR.rotation.set(0.28, -0.22, -0.46);
    body.add(wingL, wingR);

    const finGeo = new RoundedBoxGeometry(1.22, 0.08, 0.44, 2, 0.04);
    const finL = new THREE.Mesh(finGeo, glowMat);
    finL.position.set(-1.6, 2.38, -0.45);
    finL.rotation.z = 0.65;
    const finR = finL.clone();
    finR.position.x = 1.6;
    finR.rotation.z = -0.65;
    body.add(finL, finR);

    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.1, 8, 14), matteVinyl);
    tail.rotation.x = -Math.PI * 0.42;
    tail.position.set(0, 0.78, -0.95);
    body.add(tail);

    ringA = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.065, 12, 48), armorFigurine);
    ringA.position.y = 1.6;
    ringA.rotation.x = Math.PI * 0.3;
    ringB = new THREE.Mesh(new THREE.TorusGeometry(2.02, 0.045, 12, 48), glowMat);
    ringB.position.y = 1.6;
    ringB.rotation.set(0.9, 0.2, 0.6);
    body.add(ringA, ringB);
  } else if (spec.archetype === 'serpent' || spec.archetype === 'hydra' || spec.archetype === 'phoenix') {
    const segGeo = new THREE.SphereGeometry(0.38, 18, 14);
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Mesh(segGeo, i % 2 === 0 ? armorFigurine : matteVinyl);
      seg.position.set(Math.sin(i * 1.1) * 0.34, 0.45 + i * 0.4, -i * 0.14);
      seg.scale.setScalar(1.06 - i * 0.08);
      body.add(seg);
    }
    const head = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.56, 0.64, 3, 0.18), armorFigurine);
    head.position.set(0, 1.98, 0.22);
    body.add(head);
    addExpressiveEyes(body, 2.04, 0.52, 0.15, spec.accentColor);

    const crestGeo = new THREE.CapsuleGeometry(0.08, 0.34, 6, 12);
    const c1 = new THREE.Mesh(crestGeo, glowMat);
    c1.position.set(-0.24, 2.4, 0.12);
    c1.rotation.z = 0.42;
    const c2 = c1.clone();
    c2.position.x = 0.24;
    c2.rotation.z = -0.42;
    body.add(c1, c2);

    ringA = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.05, 12, 36), glowMat);
    ringA.position.y = 1.15;
    ringA.rotation.x = Math.PI * 0.45;
    body.add(ringA);
  } else if (spec.archetype === 'beacon' || spec.archetype === 'prism') {
    const basePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.62, 0.0),
      new THREE.Vector2(0.56, 0.35),
      new THREE.Vector2(0.4, 1.32),
      new THREE.Vector2(0.0, 1.35),
    ];
    const base = new THREE.Mesh(new THREE.LatheGeometry(basePts, 20), matteVinyl);
    body.add(base);

    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.44, 20, 16), glowMat);
    lantern.position.y = 1.72;
    body.add(lantern);

    const capPts = [
      new THREE.Vector2(0.0, 0.56),
      new THREE.Vector2(0.18, 0.46),
      new THREE.Vector2(0.58, 0.0),
      new THREE.Vector2(0.0, 0.0),
    ];
    const cap = new THREE.Mesh(new THREE.LatheGeometry(capPts, 20), armorFigurine);
    cap.position.y = 2.02;
    body.add(cap);

    addExpressiveEyes(body, 1.12, 0.42, 0.14, spec.accentColor);
    ringA = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.048, 12, 36), armorFigurine);
    ringA.position.y = 1.72;
    ringA.rotation.x = Math.PI * 0.5;
    body.add(ringA);
  } else {
    // Expressive Toy-Vinyl Golem / Sentinel / Neural / Agent
    const torso = new THREE.Mesh(new RoundedBoxGeometry(0.96, 1.02, 0.72, 3, 0.2), matteVinyl);
    torso.position.y = 1.14;
    body.add(torso);

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.26, 18, 14), glowMat);
    core.scale.set(1, 1, 0.55);
    core.position.set(0, 1.16, 0.36);
    body.add(core);

    const head = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.62, 0.66, 3, 0.2), armorFigurine);
    head.position.y = 1.96;
    body.add(head);

    const facePlate = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.28, 0.09, 2, 0.04), obsidianGloss);
    facePlate.position.set(0, 1.97, 0.32);
    body.add(facePlate);
    addExpressiveEyes(body, 1.97, 0.36, 0.14, spec.accentColor);

    const armGeo = new THREE.CapsuleGeometry(0.14, 0.48, 8, 14);
    const aL = new THREE.Mesh(armGeo, armorFigurine);
    aL.position.set(-0.68, 1.18, 0);
    aL.rotation.z = 0.22;
    const aR = aL.clone();
    aR.position.x = 0.68;
    aR.rotation.z = -0.22;
    body.add(aL, aR);

    const footGeo = new RoundedBoxGeometry(0.32, 0.46, 0.44, 3, 0.1);
    const fL = new THREE.Mesh(footGeo, obsidianGloss);
    fL.position.set(-0.28, 0.26, 0.04);
    const fR = fL.clone();
    fR.position.x = 0.28;
    body.add(fL, fR);

    ringA = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.048, 12, 36), armorFigurine);
    ringA.position.y = 1.3;
    ringA.rotation.x = 0.8;
    body.add(ringA);
  }

  enableShadows(body);
  body.scale.setScalar(scale);
  root.add(body);
  root.add(createContactShadow(0.95 * scale, 0.68));

  // Soft additive aura glow sprite (subtle bloom enhancement, scaled up in High mode!)
  const glowSprite = createGlowSprite(
    isCaptured ? 0x34d399 : spec.rarity === 'boss' ? 0xf472b6 : spec.primaryColor,
    2.6 * scale,
    spec.rarity === 'boss' ? 0.52 : 0.34,
  );
  glowSprite.position.set(0, 1.3 * scale, 0);
  root.add(glowSprite);

  // Smooth ground status ring (green = captured, gold = gym, pink = boss, accent = wild)
  const haloColor = isCaptured ? 0x10b981 : spec.rarity === 'boss' ? 0xec4899 : spec.rarity === 'gym' ? 0xfde047 : primary.getHex();
  const statusHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.9 * scale, 1.09 * scale, 36),
    new THREE.MeshBasicMaterial({
      color: haloColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: isCaptured ? 0.85 : 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  statusHalo.rotation.x = -Math.PI / 2;
  statusHalo.position.y = 0.045;
  root.add(statusHalo);

  // Invisible hit proxy for smooth raycasting & click-to-battle
  const hitTarget = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15 * scale, 1.15 * scale, 2.9 * scale, 12),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitTarget.position.y = 1.45 * scale;
  hitTarget.userData = { kind: 'bytemon', id: spec.id };
  root.add(hitTarget);

  return {
    id: spec.id,
    spec,
    root,
    body,
    ringA,
    ringB,
    glowSprite,
    baseY: 0,
    phase: spec.number * 0.87,
    hitTarget,
    statusHalo,
  };
}
