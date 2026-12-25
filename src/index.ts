import * as THREE from 'three';
import * as xb from 'xrblocks';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ASSET_CONFIG } from './config/assetConfig';
import { ALL_BYTEMON } from './data/bytemonData';
import { BIOMES, BIOME_LIST } from './data/worldData';
import { buildByteMonModel, type AnimatedCreature } from './scene/bytemonModels';
import {
  buildEntireWorld,
  buildPlayerRig,
  type DustParticlePool,
  type PlayerRig,
  type PortalEntry,
  type SkyDomeController,
  type SwayingTreesController,
} from './scene/worldBuilder';
import { setTextureAnisotropy } from './scene/materials';
import {
  calculateLevel,
  createBattleSession,
  evaluateSalaryReadiness,
  xpForNextLevel,
} from './game/battleLogic';
import { hydrateSaveFromIndexedDb, loadSave, persistSave, resetSave } from './game/saveStore';
import { SynthAudio } from './audio/synthAudio';
import { BattleArenaUI } from './ui/battleArena';
import { AcademyModalsUI } from './ui/modals';
import { createTitleLogoSvg, escapeHtml } from './ui/svgDiagrams';
import type {
  BattleMode,
  BattleSessionState,
  BiomeId,
  ByteMonSpec,
  GameSaveState,
  GraphicsQuality,
} from './types';

// Scratch math helpers outside render loop (zero GC per frame)
const _targetCamPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _moveVec = new THREE.Vector3();
const _tmpPortalPos = new THREE.Vector3();
const _tmpSkyTop = new THREE.Color();
const _tmpSkyHorizon = new THREE.Color();
const _tmpSkyBottom = new THREE.Color();
const _goalSkyTop = new THREE.Color();
const _goalSkyHorizon = new THREE.Color();
const _goalSkyBottom = new THREE.Color();
const _goalFog = new THREE.Color();
const _goalHemiSky = new THREE.Color();
const _goalHemiGround = new THREE.Color();
const _goalKey = new THREE.Color();
const _shadowOffset = new THREE.Vector3(16, 28, 18);
const _tmpForward = new THREE.Vector3();
const _tmpAway = new THREE.Vector3();
const _unitScale = new THREE.Vector3(1, 1, 1);

type ActionKind = 'strike' | 'dash' | 'combo' | 'slam';

interface CreatureSparState {
  homePos: THREE.Vector3;
  knockVel: THREE.Vector3;
  sparHp: number;
  maxSparHp: number;
  hitTimer: number;
  weakenedPct: number;
  koAwarded: boolean;
}

interface ShockwaveEntry {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  age: number;
  maxAge: number;
  maxScale: number;
  active: boolean;
}

class ByteMonGame extends xb.Script {
  private save: GameSaveState = loadSave();
  private audio = new SynthAudio();
  private creatures: AnimatedCreature[] = [];
  private hitTargets: THREE.Object3D[] = [];
  private groundTargets: THREE.Object3D[] = [];
  private portals: PortalEntry[] = [];
  private playerRig!: PlayerRig;
  private particles!: THREE.Points;
  private trees!: SwayingTreesController;
  private skyDome!: SkyDomeController;
  private dust!: DustParticlePool;
  private glowSprites: THREE.Sprite[] = [];
  private hubGlobe?: THREE.Object3D;
  private questBeacon!: THREE.Mesh;
  private moveGoal: THREE.Vector3 | null = null;
  private stepTimer = 0;
  private dustTimer = 0;
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private fog!: THREE.FogExp2;
  private isSoftwareGl = false;

  private lastFrameMs = performance.now();
  private playerPos = new THREE.Vector3(0, 0, 7.5);
  private playerVelY = 0;
  private playerGrounded = true;
  private squashY = 1;
  private playerYaw = Math.PI;
  private bankAngle = 0;
  private camYaw = 0;
  private camPitch = 0.38;
  private camYawVel = 0;
  private camPitchVel = 0;
  private camDist = 11.4;
  private camDistTarget = 11.4;
  private titleAngle = 0;
  private walkPhase = 0;
  private isDragging = false;
  private dragX = 0;
  private dragY = 0;
  private keys = new Set<string>();
  private touchMove = { x: 0, y: 0 };
  private clockTime = 0;
  private nearbyInteract: { kind: 'bytemon' | 'portal'; id: string; label: string } | null = null;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private envRT: THREE.WebGLRenderTarget | null = null;
  private curSkyTop = new THREE.Color();
  private curSkyHorizon = new THREE.Color();
  private curSkyBottom = new THREE.Color();
  private lastSkyLerpKey = '';
  private settingsOpen = false;
  private rendererLabel = 'WebGL2 PBR';

  private uiRoot!: HTMLElement;
  private titleEl!: HTMLElement;
  private hudEl!: HTMLElement;
  private settingsPopover!: HTMLElement;
  private promptBtn!: HTMLButtonElement;
  private combatToastEl!: HTMLElement;
  private combatToastTimer: number | null = null;
  private actionBtnMap = new Map<ActionKind, HTMLButtonElement>();
  private sparMap = new Map<string, CreatureSparState>();
  private shockwaves: ShockwaveEntry[] = [];
  private actionSeq: { kind: ActionKind; age: number; duration: number; stepsFired: number } | null = null;
  private actionCooldowns: Record<ActionKind, number> = { strike: 0, dash: 0, combo: 0, slam: 0 };
  private dashVel = new THREE.Vector3();
  private hitstopTimer = 0;
  private camShake = 0;
  private minimapCtx!: CanvasRenderingContext2D | null;
  private battleUI!: BattleArenaUI;
  private modalsUI!: AcademyModalsUI;
  private mode: 'title' | 'playing' = 'title';

  init() {
    this.audio.muted = this.save.muted;
    this.audio.musicEnabled = this.save.musicEnabled;

    // Detect software WebGL strictly for rendering cost (pixelRatio / shadows)
    this.isSoftwareGl = (() => {
      try {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    const renderer = xb.core.renderer;
    const scene = xb.core.scene;
    if (renderer instanceof THREE.WebGLRenderer) {
      this.rendererLabel = typeof navigator !== 'undefined' && 'gpu' in navigator
        ? 'WebGL2 PBR (WebGPU Ready)'
        : 'WebGL2 PBR';
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      setTextureAnisotropy(renderer.capabilities.getMaxAnisotropy());
      if (!this.isSoftwareGl) {
        const pmrem = new THREE.PMREMGenerator(renderer);
        this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
        scene.environment = this.envRT.texture;
        if ('environmentIntensity' in scene) {
          (scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = 0.7;
        }
        pmrem.dispose();
      }
    }

    const startBiome = BIOMES[this.save.currentBiome] ?? BIOMES.hub;
    this.fog = new THREE.FogExp2(startBiome.fogColor, startBiome.fogDensity);
    scene.background = new THREE.Color(startBiome.skyHorizon);
    scene.fog = this.fog;

    this.curSkyTop.setHex(startBiome.skyTop);
    this.curSkyHorizon.setHex(startBiome.skyHorizon);
    this.curSkyBottom.setHex(startBiome.fogColor).multiplyScalar(0.55);

    // 3-Point Stylized Rig (Hemisphere + Key with moving ±22 shadow frustum + soft Rim)
    this.hemiLight = new THREE.HemisphereLight(startBiome.hemiSky, startBiome.hemiGround, 1.35);
    this.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(startBiome.keyLightColor, 2.15);
    this.keyLight.position.copy(_shadowOffset);
    this.keyLight.castShadow = !this.isSoftwareGl && this.save.graphicsQuality !== 'battery';
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 88;
    const d = 22;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.keyLight.shadow.radius = 2.5;
    this.add(this.keyLight);
    this.add(this.keyLight.target);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.75);
    rimLight.position.set(-18, 16, -22);
    this.add(rimLight);

    // Build entire interconnected Roblox-Plus 3D campus + 5 themed biomes
    const world = buildEntireWorld();
    this.add(world.worldGroup);
    this.portals = world.portals;
    this.particles = world.particles;
    this.trees = world.trees;
    this.skyDome = world.skyDome;
    this.dust = world.dust;
    this.glowSprites = world.glowSprites;
    this.hubGlobe = world.hubGlobe;
    this.hitTargets.push(...world.portalMeshes);
    this.groundTargets.push(...world.groundMeshes);
    this.skyDome.updateColors(this.curSkyTop, this.curSkyHorizon, this.curSkyBottom);

    // Pulsing ground beacon highlighting the next active quest ByteMon
    this.questBeacon = new THREE.Mesh(
      new THREE.RingGeometry(1.35, 1.72, 36),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      }),
    );
    this.questBeacon.rotation.x = -Math.PI / 2;
    this.questBeacon.position.y = 0.08;
    this.questBeacon.visible = false;
    this.add(this.questBeacon);

    // Pre-allocated shockwave ring pool for physical combat impacts
    for (let i = 0; i < 4; i++) {
      const geo = new THREE.RingGeometry(0.35, 0.62, 32);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.09;
      mesh.visible = false;
      this.add(mesh);
      this.shockwaves.push({ mesh, age: 0, maxAge: 0.45, maxScale: 4.5, active: false });
    }

    // Spawn all 18 glossy figurine 3D ByteMon in their home biomes
    for (const spec of ALL_BYTEMON) {
      const biome = BIOMES[spec.biome];
      const captured = this.save.capturedIds.includes(spec.id);
      const creature = buildByteMonModel(spec, captured);
      creature.root.position.set(biome.center.x + spec.worldOffset.x, 0, biome.center.z + spec.worldOffset.z);
      creature.root.lookAt(biome.center.x, 0, biome.center.z);
      this.add(creature.root);
      this.creatures.push(creature);
      this.sparMap.set(creature.id, {
        homePos: creature.root.position.clone(),
        knockVel: new THREE.Vector3(),
        sparHp: 100,
        maxSparHp: 100,
        hitTimer: 0,
        weakenedPct: 0,
        koAwarded: false,
      });
      this.hitTargets.push(creature.hitTarget);
      this.glowSprites.push(creature.glowSprite);
    }

    // Build articulated chibi / R15-inspired third-person player avatar
    this.playerRig = buildPlayerRig();
    this.playerPos.set(startBiome.spawnPos.x, 0, startBiome.spawnPos.z);
    this.playerRig.root.position.copy(this.playerPos);
    this.add(this.playerRig.root);

    this.applyGraphicsQuality(this.save.graphicsQuality, false);

    // World-space welcome hint card for XR headset users inside the atrium
    const xrCard = new xb.UICard({
      size: { width: 1.4, height: 'auto' },
      style: {
        padding: 20,
        gap: 8,
        backgroundColor: 'rgba(15,23,42,0.88)',
        borderRadius: 20,
      },
    });
    xrCard.position.set(0, 2.2, -3.2);
    xrCard.add(
      new xb.UIText({ text: 'ByteMon Academy', style: { fontSize: 34, color: '#38bdf8' } }),
      new xb.UIText({
        text: 'Select glowing portals or ByteMon to launch Label, SQL/Code & Debug battles.',
        style: { fontSize: 18, color: '#e2e8f0' },
      }),
    );
    this.add(xrCard);

    this.buildDOM();
    this.bindInputs();

    // Hydrate richer IndexedDB save asynchronously (merges seamlessly over localStorage mirror)
    void hydrateSaveFromIndexedDb().then((idbSave) => {
      if (!idbSave) return;
      if (new Date(idbSave.lastSavedAt).getTime() >= new Date(this.save.lastSavedAt).getTime()) {
        this.save = idbSave;
        this.refreshCreatureHalos();
        this.updateHUD();
      }
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      this.startGame();
    } else {
      document.body.dataset.state = 'title';
      this.titleEl.classList.remove('hidden');
      this.hudEl.classList.add('hidden');
    }
    this.updateHUD();
  }

  onSimulatorStarted() {
    const active = BIOMES[this.save.currentBiome] ?? BIOMES.hub;
    xb.core.scene.background = new THREE.Color(active.skyTop);
    if (this.fog) {
      this.fog.color.setHex(active.fogColor);
      this.fog.density = active.fogDensity;
    }
  }

  private buildDOM(): void {
    this.uiRoot = document.getElementById('root') ?? document.body;
    const shell = document.createElement('div');
    shell.id = 'ui-root';
    this.uiRoot.appendChild(shell);

    // Title Screen (full-viewport over live 3D Campus Hub)
    this.titleEl = document.createElement('section');
    this.titleEl.id = 'title-screen';
    this.titleEl.innerHTML = `
      <div class="title-left">
        ${createTitleLogoSvg()}
        <p class="title-tagline">Zero-Code Rookie to $4,000–$5,000/mo AI Engineer. Explore 5 3D biomes, capture 18 ByteMon via Visual Label Match, Live SQL/Code Strikes &amp; Production Bug Boss Fights. 100% Free &amp; Offline.</p>
        <div class="title-cta-row">
          <button type="button" class="btn-primary" id="btn-start-game" data-start="true">Start Quest</button>
          <button type="button" class="btn-ghost" id="btn-title-cutscene">Watch Boss Cutscene</button>
          <button type="button" class="btn-ghost" id="btn-title-sql">Open SQL Lab</button>
        </div>
      </div>
      <div class="title-keyart-card">
        <img src="${ASSET_CONFIG.keyArt.sqlGolem}" alt="PostgreSQL Cyber-Golem ByteMon" referrerpolicy="no-referrer" />
        <div class="title-keyart-caption">
          <span><strong>#04 IndexLord</strong> · SQL Boss</span>
          <span style="color:#38bdf8">3D Ready</span>
        </div>
      </div>
      <div class="title-controls-hint">WASD / Arrows Move · Shift Sprint · Drag Orbit · E / Click Interact · M Map · B ByteDex · Q SQL Lab</div>
    `;
    shell.appendChild(this.titleEl);

    // Playing HUD Layer
    this.hudEl = document.createElement('div');
    this.hudEl.id = 'hud-layer';
    this.hudEl.innerHTML = `
      <div class="hud-top-left">
        <div class="hud-card">
          <div class="biome-row">
            <span class="biome-name" id="hud-biome-name">Campus Hub</span>
            <span class="level-pill" id="hud-level">LV 1</span>
          </div>
          <div class="xp-bar"><div class="xp-fill" id="hud-xp-fill" style="width:0%"></div></div>
          <div class="hud-stats">
            <span id="hud-dex">0/18 Dex</span>
            <span id="hud-balls">18 Balls</span>
            <span id="hud-salary">$0–$1.2k/mo</span>
          </div>
          <div class="badges-row" id="hud-badges"></div>
        </div>
        <div class="hud-card quest-card">
          <div class="quest-kicker">Active Quest</div>
          <div id="hud-quest-text">Enter any glowing biome portal to capture your first ByteMon.</div>
        </div>
      </div>

      <div class="hud-top-right">
        <div class="hud-icon-bar">
          <button type="button" class="icon-btn expl-global-btn" id="btn-toggle-expl" title="Switch Beginner ELI5 / Pro Engineer Mode">ELI5</button>
          <button type="button" class="icon-btn" id="btn-open-map" title="Fast-Travel Map [M]">Map</button>
          <button type="button" class="icon-btn" id="btn-open-dex" title="ByteDex Cheat-Sheets [B]">Dex</button>
          <button type="button" class="icon-btn" id="btn-open-sql" title="Live SQL Lab [Q]">SQL</button>
          <button type="button" class="icon-btn" id="btn-open-dojo" title="Weak Skills Dojo [J]">Dojo</button>
          <button type="button" class="icon-btn" id="btn-open-road" title="AI Engineer Roadmap [G]">Career</button>
          <button type="button" class="icon-btn" id="btn-open-creator" title="Creator Asset Studio [K]">Studio</button>
          <button type="button" class="icon-btn" id="btn-toggle-audio" aria-label="Toggle Audio">SFX</button>
          <button type="button" class="icon-btn" id="btn-open-settings" aria-label="Graphics Settings" title="Graphics Quality Settings">⚙</button>
          <button type="button" class="icon-btn" id="btn-open-pause" aria-label="Pause Game">||</button>
        </div>
        <div class="settings-popover hidden" id="graphics-popover" role="dialog" aria-label="Graphics Quality Settings">
          <div class="settings-head">
            <strong>Graphics Quality</strong>
            <button type="button" class="jargon-close" id="btn-close-settings" aria-label="Close graphics settings">×</button>
          </div>
          <p class="settings-meta" id="settings-renderer-label">WebGL2 PBR · ACES Filmic</p>
          <div class="quality-options">
            <button type="button" class="quality-btn" data-quality="smooth">
              <strong>Smooth (Default)</strong>
              <span>60 FPS safe · 1024px PCF shadows</span>
            </button>
            <button type="button" class="quality-btn" data-quality="high">
              <strong>High</strong>
              <span>2048px soft shadows + subtle bloom glow</span>
            </button>
            <button type="button" class="quality-btn" data-quality="battery">
              <strong>Battery Saver</strong>
              <span>0.75× pixel ratio · shadows off</span>
            </button>
          </div>
        </div>
        <canvas id="minimap-canvas" width="140" height="140" title="Click to open Fast-Travel Map"></canvas>
      </div>

      <div class="world-combat-toast hidden" id="combat-toast" aria-live="polite"></div>

      <button type="button" class="dock-prompt hidden" id="interact-prompt"></button>

      <div class="action-bar" role="group" aria-label="Physical Combat Actions">
        <button type="button" class="action-btn strike" data-world-act="strike" title="Quick Punch [1 or F]">
          <span class="act-key">1/F</span>
          <span class="act-icon">👊</span>
          <span>Strike</span>
        </button>
        <button type="button" class="action-btn dash" data-world-act="dash" title="Burst Dash [2]">
          <span class="act-key">2</span>
          <span class="act-icon">💨</span>
          <span>Dash</span>
        </button>
        <button type="button" class="action-btn combo" data-world-act="combo" title="3-Hit Action Sequence [3]">
          <span class="act-key">3</span>
          <span class="act-icon">⚡</span>
          <span>Combo</span>
        </button>
        <button type="button" class="action-btn slam" data-world-act="slam" title="Radial Shockwave Slam [4]">
          <span class="act-key">4</span>
          <span class="act-icon">💥</span>
          <span>Slam</span>
        </button>
      </div>

      <div class="touch-dpad" aria-label="Touch Movement Controls">
        <div></div><button type="button" class="dpad-btn" data-dir="up">▲</button><div></div>
        <button type="button" class="dpad-btn" data-dir="left">◀</button><button type="button" class="dpad-btn" data-dir="act">E</button><button type="button" class="dpad-btn" data-dir="right">▶</button>
        <div></div><button type="button" class="dpad-btn" data-dir="down">▼</button><div></div>
      </div>

      <nav class="hud-bottom-dock" aria-label="Biome Fast Travel">
        ${BIOME_LIST.map((b) => `<button type="button" class="dock-btn" data-dock-biome="${b.id}">${escapeHtml(b.shortName)}</button>`).join('')}
        <button type="button" class="dock-btn" id="btn-dock-cutscene" style="color:#f472b6">Boss Intro</button>
      </nav>
    `;
    shell.appendChild(this.hudEl);

    this.promptBtn = this.hudEl.querySelector('#interact-prompt') as HTMLButtonElement;
    this.combatToastEl = this.hudEl.querySelector('#combat-toast') as HTMLElement;
    this.hudEl.querySelectorAll<HTMLButtonElement>('[data-world-act]').forEach((btn) => {
      const kind = btn.dataset.worldAct as ActionKind;
      this.actionBtnMap.set(kind, btn);
      btn.addEventListener('click', () => this.triggerActionSequence(kind));
    });
    this.settingsPopover = this.hudEl.querySelector('#graphics-popover') as HTMLElement;
    const rendererEl = this.hudEl.querySelector('#settings-renderer-label');
    if (rendererEl) rendererEl.textContent = `${this.rendererLabel} · ACES Filmic`;
    const minimap = this.hudEl.querySelector('#minimap-canvas') as HTMLCanvasElement;
    this.minimapCtx = minimap.getContext('2d');
    minimap.addEventListener('click', () => this.openModal('map'));

    this.battleUI = new BattleArenaUI(shell, {
      getExplanationMode: () => this.save.explanationMode,
      setExplanationMode: (m) => {
        this.save.explanationMode = m;
        persistSave(this.save);
      },
      getByteBalls: () => this.save.byteBalls,
      spendByteBall: () => {
        if (this.save.byteBalls <= 0) return false;
        this.save.byteBalls--;
        persistSave(this.save);
        this.updateHUD();
        return true;
      },
      onAudio: (k) => {
        if (k === 'click') this.audio.playClick();
        else if (k === 'hit') this.audio.playHit(false);
        else if (k === 'crit') this.audio.playHit(true);
        else if (k === 'miss') this.audio.playMiss();
        else if (k === 'capture') this.audio.playCapture();
        else if (k === 'victory') this.audio.playVictory();
        else if (k === 'wobble') this.audio.playBallWobble();
        else if (k === 'punch') this.audio.playPunch(false);
        else if (k === 'slam') this.audio.playSlam();
        else if (k === 'parry') this.audio.playParry();
        else if (k === 'whoosh') this.audio.playWhoosh();
      },
      onMiss: (byteMonId, byteMonName, biome, mode) => {
        const key = `${byteMonId}:${mode}`;
        const existing = this.save.weakSkills.find((w) => w.key === key);
        if (existing) {
          existing.misses++;
          existing.lastMissedAt = new Date().toISOString();
        } else {
          this.save.weakSkills.push({
            key,
            byteMonId,
            byteMonName,
            biome,
            mode,
            misses: 1,
            lastMissedAt: new Date().toISOString(),
          });
        }
        persistSave(this.save);
        this.updateHUD();
      },
      onStateChange: (st: BattleSessionState) => {
        if (st.lastResult === 'hit' || st.lastResult === 'crit') {
          this.save.totalCorrect++;
          this.save.totalAttempts++;
          this.save.streak++;
        } else if (st.lastResult === 'miss') {
          this.save.totalAttempts++;
          this.save.streak = 0;
        }
        persistSave(this.save);
      },
      onFinish: (st, outcome) => {
        if (outcome === 'captured' || outcome === 'won') {
          this.awardBattleVictory(st.byteMon, outcome === 'captured');
        }
        this.updateHUD();
      },
    });

    this.modalsUI = new AcademyModalsUI(shell, {
      getSave: () => this.save,
      onWarp: (biome) => this.warpToBiome(biome),
      onBattle: (spec, mode) => this.startBattle(spec, mode),
      onToggleDeliverable: (id) => {
        const idx = this.save.completedDeliverables.indexOf(id);
        if (idx >= 0) this.save.completedDeliverables.splice(idx, 1);
        else this.save.completedDeliverables.push(id);
        persistSave(this.save);
        this.updateHUD();
      },
      onSaveNote: (byteMonId, note) => {
        this.save.customNotes[byteMonId] = note;
        persistSave(this.save);
      },
      onClearWeakSkill: (key) => {
        this.save.weakSkills = this.save.weakSkills.filter((w) => w.key !== key);
        persistSave(this.save);
        this.updateHUD();
      },
      onImportSave: (imported) => {
        this.save = imported;
        this.audio.muted = imported.muted;
        this.audio.musicEnabled = imported.musicEnabled;
        this.applyGraphicsQuality(imported.graphicsQuality, false);
        this.warpToBiome(imported.currentBiome);
        this.refreshCreatureHalos();
        this.updateHUD();
      },
      onResetSave: () => {
        this.save = resetSave();
        this.warpToBiome('hub');
        this.refreshCreatureHalos();
        this.updateHUD();
      },
      onResume: () => {
        document.body.dataset.state = 'playing';
      },
      onTitle: () => {
        this.mode = 'title';
        document.body.dataset.state = 'title';
        this.titleEl.classList.remove('hidden');
        this.hudEl.classList.add('hidden');
      },
      onClose: () => {
        if (this.mode === 'playing' && !this.battleUI.isOpen()) {
          document.body.dataset.state = 'playing';
        }
      },
      onAudio: (k) => {
        if (k === 'portal') this.audio.playPortal();
        else this.audio.playClick();
      },
    });

    // Title buttons
    this.titleEl.querySelector('#btn-start-game')?.addEventListener('click', () => this.startGame());
    this.titleEl.querySelector('#btn-title-cutscene')?.addEventListener('click', () => {
      this.startGame();
      this.openModal('cutscene');
    });
    this.titleEl.querySelector('#btn-title-sql')?.addEventListener('click', () => {
      this.startGame();
      this.openModal('sql');
    });

    // HUD buttons
    this.hudEl.querySelector('#btn-toggle-expl')?.addEventListener('click', () => {
      this.audio.playClick();
      this.save.explanationMode = this.save.explanationMode === 'eli5' ? 'pro' : 'eli5';
      persistSave(this.save);
      this.updateHUD();
      this.battleUI.rerenderIfOpen();
    });
    this.hudEl.querySelector('#btn-open-settings')?.addEventListener('click', () => {
      this.audio.playClick();
      this.settingsOpen = !this.settingsOpen;
      this.settingsPopover.classList.toggle('hidden', !this.settingsOpen);
    });
    this.hudEl.querySelector('#btn-close-settings')?.addEventListener('click', () => {
      this.settingsOpen = false;
      this.settingsPopover.classList.add('hidden');
    });
    this.hudEl.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        const q = btn.dataset.quality as GraphicsQuality;
        this.applyGraphicsQuality(q, true);
      });
    });
    this.hudEl.querySelector('#btn-open-map')?.addEventListener('click', () => this.openModal('map'));
    this.hudEl.querySelector('#btn-open-dex')?.addEventListener('click', () => this.openModal('bytedex'));
    this.hudEl.querySelector('#btn-open-sql')?.addEventListener('click', () => this.openModal('sql'));
    this.hudEl.querySelector('#btn-open-dojo')?.addEventListener('click', () => this.openModal('dojo'));
    this.hudEl.querySelector('#btn-open-road')?.addEventListener('click', () => this.openModal('roadmap'));
    this.hudEl.querySelector('#btn-open-creator')?.addEventListener('click', () => this.openModal('creator'));
    this.hudEl.querySelector('#btn-open-pause')?.addEventListener('click', () => this.openModal('pause'));
    this.hudEl.querySelector('#btn-dock-cutscene')?.addEventListener('click', () => this.openModal('cutscene'));
    this.hudEl.querySelector('#btn-toggle-audio')?.addEventListener('click', (e) => {
      this.save.muted = !this.save.muted;
      this.audio.muted = this.save.muted;
      if (!this.save.muted) this.audio.startAmbient();
      (e.currentTarget as HTMLButtonElement).textContent = this.save.muted ? 'MUTE' : 'SFX';
      persistSave(this.save);
    });
    this.promptBtn.addEventListener('click', () => this.triggerNearbyInteract());

    this.hudEl.querySelectorAll<HTMLButtonElement>('[data-dock-biome]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playPortal();
        this.warpToBiome(btn.dataset.dockBiome as BiomeId);
      });
    });

    // Mobile Touch D-Pad
    this.hudEl.querySelectorAll<HTMLButtonElement>('[data-dir]').forEach((btn) => {
      const dir = btn.dataset.dir!;
      if (dir === 'act') {
        btn.addEventListener('click', () => this.triggerNearbyInteract());
        return;
      }
      const set = (on: boolean) => {
        if (dir === 'up') this.touchMove.y = on ? -1 : 0;
        if (dir === 'down') this.touchMove.y = on ? 1 : 0;
        if (dir === 'left') this.touchMove.x = on ? -1 : 0;
        if (dir === 'right') this.touchMove.x = on ? 1 : 0;
      };
      btn.addEventListener('pointerdown', () => set(true));
      btn.addEventListener('pointerup', () => set(false));
      btn.addEventListener('pointercancel', () => set(false));
      btn.addEventListener('pointerleave', () => set(false));
    });
  }

  private bindInputs(): void {
    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const code = e.code;

      if (this.mode === 'title' && (code === 'Enter' || code === 'Space')) {
        e.preventDefault();
        this.startGame();
        return;
      }
      if (code === 'Escape') {
        if (this.modalsUI.isOpen()) {
          this.modalsUI.close();
          return;
        }
        if (this.battleUI.isOpen()) return;
        if (this.mode === 'playing') {
          this.openModal('pause');
        }
        return;
      }
      if (this.mode === 'playing' && !this.battleUI.isOpen() && !this.modalsUI.isOpen()) {
        if ((code === 'KeyE' || code === 'Enter') && this.nearbyInteract) {
          e.preventDefault();
          this.triggerNearbyInteract();
          return;
        }
        if (code === 'Space') {
          e.preventDefault();
          if (this.nearbyInteract) {
            this.triggerNearbyInteract();
            return;
          }
          if (this.playerGrounded) {
            this.playerVelY = 7.4;
            this.playerGrounded = false;
            this.squashY = 1.24; // stretch on launch
            this.dust.spawnBurst(this.playerPos, 5, true);
            this.audio.playClick();
          }
          return;
        }
        if (code === 'KeyF' || code === 'Digit1') { this.triggerActionSequence('strike'); return; }
        if (code === 'Digit2') { this.triggerActionSequence('dash'); return; }
        if (code === 'Digit3') { this.triggerActionSequence('combo'); return; }
        if (code === 'Digit4') { this.triggerActionSequence('slam'); return; }
        if (code === 'KeyM') { this.openModal('map'); return; }
        if (code === 'KeyB') { this.openModal('bytedex'); return; }
        if (code === 'KeyQ') { this.openModal('sql'); return; }
        if (code === 'KeyJ') { this.openModal('dojo'); return; }
        if (code === 'KeyG') { this.openModal('roadmap'); return; }
        if (code === 'KeyK') { this.openModal('creator'); return; }
      }
      this.keys.add(code);
    });

    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchMove.x = 0;
      this.touchMove.y = 0;
      this.isDragging = false;
    });

    // Mouse-drag orbit with inertia + zoom wheel + click-to-interact
    let downX = 0;
    let downY = 0;
    window.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).tagName !== 'CANVAS') return;
      if (this.mode !== 'playing' || this.battleUI.isOpen() || this.modalsUI.isOpen()) return;
      this.isDragging = true;
      this.dragX = e.clientX;
      this.dragY = e.clientY;
      downX = e.clientX;
      downY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.dragX;
      const dy = e.clientY - this.dragY;
      this.dragX = e.clientX;
      this.dragY = e.clientY;
      this.camYawVel = -dx * 0.011;
      this.camPitchVel = dy * 0.007;
      this.camYaw -= dx * 0.006;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.004, 0.2, 0.94);
    });

    window.addEventListener('pointerup', (e) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (moved < 6 && this.mode === 'playing' && !this.battleUI.isOpen() && !this.modalsUI.isOpen()) {
        this.pickWorldTarget(e.clientX, e.clientY);
      }
    });

    window.addEventListener('wheel', (e) => {
      if (this.mode !== 'playing' || this.battleUI.isOpen() || this.modalsUI.isOpen()) return;
      if ((e.target as HTMLElement).tagName !== 'CANVAS') return;
      this.camDistTarget = THREE.MathUtils.clamp(this.camDistTarget + e.deltaY * 0.008, 7.2, 18.0);
    }, { passive: true });
  }

  private pickWorldTarget(clientX: number, clientY: number): void {
    const cam = xb.core.camera;
    if (!cam) return;
    this.pointerNdc.x = (clientX / window.innerWidth) * 2 - 1;
    this.pointerNdc.y = -(clientY / window.innerHeight) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, cam);
    const hits = this.raycaster.intersectObjects(this.hitTargets, false);
    if (hits.length > 0) {
      const data = hits[0].object.userData as { kind?: string; id?: string; targetBiome?: BiomeId };
      if (data.kind === 'portal' && data.targetBiome) {
        this.audio.playPortal();
        this.warpToBiome(data.targetBiome);
        return;
      } else if (data.kind === 'bytemon' && data.id) {
        const spec = ALL_BYTEMON.find((b) => b.id === data.id);
        if (spec) {
          this.startBattle(spec);
          return;
        }
      }
    }
    // Click-to-move on active biome ground deck
    const gHits = this.raycaster.intersectObjects(this.groundTargets, false);
    if (gHits.length > 0) {
      const hit = gHits[0];
      if ((hit.object.userData as { biomeId?: BiomeId }).biomeId === this.save.currentBiome) {
        this.moveGoal = new THREE.Vector3(hit.point.x, 0, hit.point.z);
        this.audio.playClick();
      }
    }
  }

  private startGame(): void {
    this.audio.unlock();
    this.audio.playClick();
    this.audio.startAmbient();
    this.mode = 'playing';
    document.body.dataset.state = 'playing';
    this.titleEl.classList.add('hidden');
    this.hudEl.classList.remove('hidden');
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.updateHUD();
  }

  private openModal(kind: 'map' | 'bytedex' | 'sql' | 'roadmap' | 'cutscene' | 'dojo' | 'creator' | 'pause'): void {
    this.audio.playClick();
    this.keys.clear();
    this.moveGoal = null;
    this.modalsUI.open(kind);
  }

  private applyGraphicsQuality(quality: GraphicsQuality, saveChoice: boolean): void {
    this.save.graphicsQuality = quality;
    document.body.dataset.quality = quality;
    const renderer = xb.core.renderer;
    if (renderer instanceof THREE.WebGLRenderer) {
      const basePr = Math.min(window.devicePixelRatio || 1, 2);
      if (this.isSoftwareGl) {
        renderer.setPixelRatio(0.6);
        renderer.shadowMap.enabled = false;
      } else if (quality === 'battery') {
        renderer.setPixelRatio(0.75);
        renderer.shadowMap.enabled = false;
      } else if (quality === 'high') {
        renderer.setPixelRatio(basePr);
        renderer.shadowMap.enabled = true;
      } else {
        renderer.setPixelRatio(basePr);
        renderer.shadowMap.enabled = true;
      }
      renderer.toneMappingExposure = quality === 'high' ? 1.15 : 1.1;
    }

    if (this.keyLight) {
      const nextSize = quality === 'high' ? 2048 : 1024;
      this.keyLight.castShadow = !this.isSoftwareGl && quality !== 'battery';
      if (this.keyLight.shadow.mapSize.x !== nextSize) {
        this.keyLight.shadow.mapSize.set(nextSize, nextSize);
        this.keyLight.shadow.map?.dispose();
        this.keyLight.shadow.map = null;
      }
    }

    // Subtle bloom halo boost in High mode (zero multi-pass cost!)
    const bloomMult = quality === 'high' ? 1.38 : quality === 'battery' ? 0.55 : 0.95;
    for (const sp of this.glowSprites) {
      const baseOp = (sp.userData?.baseOpacity as number) ?? 0.3;
      const baseScale = (sp.userData?.baseScale as number) ?? 3.0;
      (sp.material as THREE.SpriteMaterial).opacity = Math.min(0.85, baseOp * bloomMult);
      sp.scale.set(baseScale * (quality === 'high' ? 1.18 : 1), baseScale * (quality === 'high' ? 1.18 : 1), 1);
    }

    this.hudEl?.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.quality === quality);
    });

    if (saveChoice) persistSave(this.save);
  }

  private warpToBiome(biomeId: BiomeId): void {
    const biome = BIOMES[biomeId];
    this.save.currentBiome = biomeId;
    this.moveGoal = null;
    this.playerPos.set(biome.spawnPos.x, 0, biome.spawnPos.z);
    this.playerRig.root.position.copy(this.playerPos);
    this.camYaw = 0;
    this.camYawVel = 0;
    this.dust.spawnBurst(this.playerPos, 6, true);
    persistSave(this.save);
    this.updateHUD();
  }

  private startBattle(spec: ByteMonSpec, mode?: BattleMode): void {
    this.keys.clear();
    this.moveGoal = null;
    this.audio.playBattleStart();
    const session = createBattleSession(spec, this.save.level);
    const spar = this.sparMap.get(spec.id);
    if (spar && spar.weakenedPct > 0) {
      const reduced = Math.max(15, Math.round(session.enemyMaxHp * (1 - spar.weakenedPct)));
      session.enemyHp = reduced;
      session.log = `Sparring Bonus! Physical hits weakened ${spec.name} by ${Math.round(spar.weakenedPct * 100)}% before battle (${reduced}/${session.enemyMaxHp} HP)!`;
    }
    this.battleUI.open(session, mode);
  }

  private getPlayerForward(out: THREE.Vector3): THREE.Vector3 {
    return out.set(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw)).normalize();
  }

  private showCombatToast(msg: string, tone: 'hit' | 'crit' | 'ko' = 'hit'): void {
    if (!this.combatToastEl) return;
    this.combatToastEl.textContent = msg;
    this.combatToastEl.classList.remove('hidden', 'crit', 'ko');
    if (tone === 'crit') this.combatToastEl.classList.add('crit');
    else if (tone === 'ko') this.combatToastEl.classList.add('ko');
    // Restart pop animation cleanly
    this.combatToastEl.style.animation = 'none';
    void this.combatToastEl.offsetWidth;
    this.combatToastEl.style.animation = '';
    if (this.combatToastTimer !== null) window.clearTimeout(this.combatToastTimer);
    this.combatToastTimer = window.setTimeout(() => {
      this.combatToastEl.classList.add('hidden');
      this.combatToastTimer = null;
    }, 1850);
  }

  private spawnShockwave(x: number, z: number, color: number, maxScale = 4.5, maxAge = 0.45): void {
    const entry = this.shockwaves.find((s) => !s.active) ?? this.shockwaves[0];
    entry.active = true;
    entry.age = 0;
    entry.maxAge = maxAge;
    entry.maxScale = maxScale;
    entry.mesh.position.set(x, 0.09, z);
    entry.mesh.scale.setScalar(0.5);
    entry.mesh.material.color.setHex(color);
    entry.mesh.material.opacity = 0.92;
    entry.mesh.visible = true;
  }

  private triggerActionSequence(kind: ActionKind): void {
    if (this.mode !== 'playing' || this.battleUI.isOpen() || this.modalsUI.isOpen()) return;
    if (this.actionCooldowns[kind] > 0) return;

    this.audio.unlock();
    const btn = this.actionBtnMap.get(kind);
    if (btn) {
      btn.classList.add('firing');
      window.setTimeout(() => btn.classList.remove('firing'), 160);
    }

    const fwd = this.getPlayerForward(_tmpForward);
    this.moveGoal = null;

    if (kind === 'strike') {
      this.actionCooldowns.strike = 0.36;
      this.actionSeq = { kind: 'strike', age: 0, duration: 0.3, stepsFired: 1 };
      this.dashVel.addScaledVector(fwd, 5.5);
      this.audio.playPunch(false);
      this.dust.spawnBurst(this.playerPos, 4, true);
      const hitCount = this.applyOverworldHit(4.6, 16, 6.8, 'Quick Strike', 0xfacc15, false);
      if (hitCount === 0) {
        this.spawnShockwave(this.playerPos.x + fwd.x * 1.1, this.playerPos.z + fwd.z * 1.1, 0xfacc15, 2.3, 0.28);
        this.showCombatToast('Quick Strike!', 'hit');
      }
    } else if (kind === 'dash') {
      this.actionCooldowns.dash = 0.65;
      this.actionSeq = { kind: 'dash', age: 0, duration: 0.32, stepsFired: 1 };
      this.dashVel.copy(fwd).multiplyScalar(19);
      this.squashY = 0.82;
      this.audio.playWhoosh();
      this.spawnShockwave(this.playerPos.x, this.playerPos.z, 0x22d3ee, 3.0, 0.34);
      this.dust.spawnBurst(this.playerPos, 8, true);
      this.showCombatToast('Burst Dash!', 'hit');
    } else if (kind === 'combo') {
      this.actionCooldowns.combo = 1.25;
      this.actionSeq = { kind: 'combo', age: 0, duration: 0.86, stepsFired: 1 };
      this.dashVel.addScaledVector(fwd, 6.5);
      this.audio.playPunch(false);
      const hitCount = this.applyOverworldHit(5.0, 14, 5.2, 'Combo 1/3 · Snap Jab', 0xfb7185, false);
      if (hitCount === 0) {
        this.spawnShockwave(this.playerPos.x + fwd.x * 1.2, this.playerPos.z + fwd.z * 1.2, 0xfb7185, 2.6, 0.3);
        this.showCombatToast('Combo 1/3 · Snap Jab!', 'hit');
      }
    } else if (kind === 'slam') {
      this.actionCooldowns.slam = 1.45;
      this.actionSeq = { kind: 'slam', age: 0, duration: 0.62, stepsFired: 0 };
      if (this.playerGrounded) {
        this.playerVelY = 6.4;
        this.playerGrounded = false;
        this.squashY = 1.26;
      }
      this.audio.playWhoosh();
      this.dust.spawnBurst(this.playerPos, 5, true);
      this.showCombatToast('Rising for Pulse Slam...', 'crit');
    }
  }

  private applyOverworldHit(
    radius: number,
    dmg: number,
    knockForce: number,
    label: string,
    color: number,
    heavy: boolean,
  ): number {
    let hits = 0;
    let bestName = '';
    let bestWeakPct = 0;
    let triggeredKo = false;

    for (const c of this.creatures) {
      if (c.spec.biome !== this.save.currentBiome) continue;
      const dx = c.root.position.x - this.playerPos.x;
      const dz = c.root.position.z - this.playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > radius) continue;

      hits++;
      const spar = this.sparMap.get(c.id);
      if (!spar) continue;

      _tmpAway.set(dist > 0.01 ? dx / dist : 0, 0, dist > 0.01 ? dz / dist : 1);
      spar.knockVel.addScaledVector(_tmpAway, knockForce);
      spar.hitTimer = heavy ? 0.34 : 0.24;
      spar.sparHp = Math.max(0, spar.sparHp - dmg);
      spar.weakenedPct = Math.min(0.45, Math.round((1 - spar.sparHp / spar.maxSparHp) * 45) / 100);

      this.spawnShockwave(c.root.position.x, c.root.position.z, color, heavy ? 4.4 : 2.8, heavy ? 0.45 : 0.3);
      this.dust.spawnBurst(c.root.position, heavy ? 8 : 5, true);

      if (spar.sparHp === 0 && !spar.koAwarded) {
        spar.koAwarded = true;
        triggeredKo = true;
        this.save.xp += 25;
        this.save.level = calculateLevel(this.save.xp);
      } else {
        this.save.xp += 5;
        this.save.level = calculateLevel(this.save.xp);
      }

      bestName = c.spec.name;
      bestWeakPct = Math.round(spar.weakenedPct * 100);
    }

    if (hits > 0) {
      this.hitstopTimer = heavy ? 0.048 : 0.026;
      this.camShake = Math.max(this.camShake, heavy ? 0.3 : 0.14);
      persistSave(this.save);
      this.updateHUD();
      if (triggeredKo) {
        this.showCombatToast(`STAGGER KO! ${bestName} weakened (-${bestWeakPct}% HP · +25 XP)`, 'ko');
      } else {
        this.showCombatToast(
          `${label}! -${dmg} ${bestName}${hits > 1 ? ` +${hits - 1}` : ''} (Battle HP -${bestWeakPct}%)`,
          heavy ? 'crit' : 'hit',
        );
      }
    }
    return hits;
  }

  private awardBattleVictory(spec: ByteMonSpec, captured: boolean): void {
    if (!this.save.defeatedIds.includes(spec.id)) {
      this.save.defeatedIds.push(spec.id);
      this.save.xp += spec.xpReward;
      this.save.byteBalls += 2;
    } else {
      this.save.xp += Math.round(spec.xpReward * 0.4);
    }
    if (captured && !this.save.capturedIds.includes(spec.id)) {
      this.save.capturedIds.push(spec.id);
    }
    const biome = BIOMES[spec.biome];
    if ((spec.rarity === 'gym' || spec.rarity === 'boss') && !this.save.badges.includes(biome.badgeName)) {
      this.save.badges.push(biome.badgeName);
    }
    if (spec.id === 'autoslop') {
      this.save.bossDefeated = true;
    }
    this.save.level = calculateLevel(this.save.xp);
    persistSave(this.save);
    this.refreshCreatureHalos();
  }

  private refreshCreatureHalos(): void {
    for (const c of this.creatures) {
      const mat = c.statusHalo.material as THREE.MeshBasicMaterial;
      if (this.save.capturedIds.includes(c.id)) {
        mat.color.setHex(0x10b981);
        mat.opacity = 0.85;
      } else if (c.spec.rarity === 'boss') {
        mat.color.setHex(0xec4899);
      } else if (c.spec.rarity === 'gym') {
        mat.color.setHex(0xfde047);
      } else {
        mat.color.set(c.spec.primaryColor);
      }
    }
  }

  private triggerNearbyInteract(): void {
    if (!this.nearbyInteract) return;
    if (this.nearbyInteract.kind === 'portal') {
      this.audio.playPortal();
      this.warpToBiome(this.nearbyInteract.id as BiomeId);
    } else {
      const spec = ALL_BYTEMON.find((b) => b.id === this.nearbyInteract!.id);
      if (spec) this.startBattle(spec);
    }
  }

  private updateHUD(): void {
    const biome = BIOMES[this.save.currentBiome];
    document.body.dataset.biome = biome.id;
    const elName = this.hudEl.querySelector('#hud-biome-name');
    const elLvl = this.hudEl.querySelector('#hud-level');
    const elXpFill = this.hudEl.querySelector('#hud-xp-fill') as HTMLElement | null;
    const elDex = this.hudEl.querySelector('#hud-dex');
    const elBalls = this.hudEl.querySelector('#hud-balls');
    const elSalary = this.hudEl.querySelector('#hud-salary');
    const elBadges = this.hudEl.querySelector('#hud-badges');
    const elQuest = this.hudEl.querySelector('#hud-quest-text');

    if (elName) elName.textContent = biome.shortName;
    if (elLvl) elLvl.textContent = `LV ${this.save.level}`;
    const prevReq = xpForNextLevel(this.save.level - 1);
    const nextReq = xpForNextLevel(this.save.level);
    const pct = Math.max(0, Math.min(100, ((this.save.xp - prevReq) / Math.max(1, nextReq - prevReq)) * 100));
    if (elXpFill) elXpFill.style.width = `${pct.toFixed(1)}%`;
    if (elDex) elDex.textContent = `${this.save.capturedIds.length}/${ALL_BYTEMON.length} Dex`;
    if (elBalls) elBalls.textContent = `${this.save.byteBalls} Balls`;

    const readiness = evaluateSalaryReadiness(this.save.badges, this.save.capturedIds.length, this.save.bossDefeated);
    if (elSalary) elSalary.textContent = readiness.estimate;

    if (elBadges) {
      elBadges.innerHTML = BIOME_LIST.filter((b) => b.id !== 'hub')
        .map((b) => {
          const earned = this.save.badges.includes(b.badgeName);
          return `<span class="badge-pip ${earned ? 'earned' : ''}" style="--pip-color:${b.badgeColor}" title="${escapeHtml(b.badgeName)}">${earned ? '★' : '◇'}</span>`;
        })
        .join('');
    }

    const dojoBtn = this.hudEl.querySelector('#btn-open-dojo');
    if (dojoBtn) {
      const n = this.save.weakSkills.length;
      dojoBtn.textContent = n > 0 ? `Dojo (${n})` : 'Dojo';
    }
    const explBtn = this.hudEl.querySelector('#btn-toggle-expl');
    if (explBtn) {
      explBtn.textContent = this.save.explanationMode === 'eli5' ? 'ELI5' : 'PRO';
      explBtn.classList.toggle('active', this.save.explanationMode === 'pro');
    }

    if (elQuest) {
      if (this.save.bossDefeated) {
        elQuest.textContent = 'Victory! All core biomes mastered — keep refining in SQL Lab or ByteDex.';
        this.questBeacon.visible = false;
      } else if (this.save.badges.length >= 4 && this.save.currentBiome !== 'ai') {
        elQuest.textContent = 'Travel to AI Apex and defeat Hallucinatron Prime!';
        this.questBeacon.visible = false;
      } else if (this.save.currentBiome === 'hub') {
        elQuest.textContent = 'Click or walk into a glowing biome portal (start with SQL Caverns!).';
        this.questBeacon.visible = false;
      } else {
        const remaining = ALL_BYTEMON.filter((m) => m.biome === biome.id && !this.save.capturedIds.includes(m.id));
        if (remaining.length > 0) {
          elQuest.textContent = `Capture ${remaining[0].name} (${remaining.length} left in ${biome.shortName}).`;
          const target = this.creatures.find((c) => c.id === remaining[0].id);
          if (target) {
            this.questBeacon.position.set(target.root.position.x, 0.08, target.root.position.z);
            this.questBeacon.visible = true;
          }
        } else {
          elQuest.textContent = `${biome.shortName} cleared! Warp to the next biome.`;
          this.questBeacon.visible = false;
        }
      }
    }

    this.hudEl.querySelectorAll<HTMLButtonElement>('[data-dock-biome]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.dockBiome === biome.id);
    });
  }

  private drawMinimap(): void {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const w = 140;
    const h = 140;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#090f1d';
    ctx.fillRect(0, 0, w, h);

    const toX = (wx: number) => w / 2 + wx * 1.25;
    const toY = (wz: number) => h / 2 + wz * 1.18;

    // Connecting lines from hub
    for (const b of BIOME_LIST) {
      if (b.id === 'hub') continue;
      ctx.strokeStyle = 'rgba(148,163,184,0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(toX(0), toY(0));
      ctx.lineTo(toX(b.center.x), toY(b.center.z));
      ctx.stroke();
    }

    // Islands
    for (const b of BIOME_LIST) {
      ctx.fillStyle = b.accentHex;
      ctx.globalAlpha = b.id === this.save.currentBiome ? 0.55 : 0.25;
      ctx.beginPath();
      ctx.arc(toX(b.center.x), toY(b.center.z), Math.max(8, b.radius * 0.65), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Creatures
    for (const c of this.creatures) {
      ctx.fillStyle = this.save.capturedIds.includes(c.id) ? '#34d399' : '#f8fafc';
      ctx.fillRect(toX(c.root.position.x) - 1.5, toY(c.root.position.z) - 1.5, 3, 3);
    }

    // Player dot
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(toX(this.playerPos.x), toY(this.playerPos.z), 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  update() {
    const nowMs = performance.now();
    const dt = Math.min(Math.max(0.001, (nowMs - this.lastFrameMs) / 1000), 0.05);
    this.lastFrameMs = nowMs;
    this.clockTime += dt;

    // Smooth sky dome, fog, and lighting palette lerp between biomes
    const activeBiome = BIOMES[this.save.currentBiome] ?? BIOMES.hub;
    _goalSkyTop.setHex(activeBiome.skyTop);
    _goalSkyHorizon.setHex(activeBiome.skyHorizon);
    _goalSkyBottom.setHex(activeBiome.fogColor).multiplyScalar(0.55);
    _goalFog.setHex(activeBiome.fogColor);
    _goalHemiSky.setHex(activeBiome.hemiSky);
    _goalHemiGround.setHex(activeBiome.hemiGround);
    _goalKey.setHex(activeBiome.keyLightColor);

    const skyLerp = 1 - Math.exp(-3.0 * dt);
    this.curSkyTop.lerp(_goalSkyTop, skyLerp);
    this.curSkyHorizon.lerp(_goalSkyHorizon, skyLerp);
    this.curSkyBottom.lerp(_goalSkyBottom, skyLerp);
    this.fog.color.lerp(_goalFog, skyLerp);
    this.fog.density = THREE.MathUtils.damp(this.fog.density, activeBiome.fogDensity, 3.0, dt);
    this.hemiLight.color.lerp(_goalHemiSky, skyLerp);
    this.hemiLight.groundColor.lerp(_goalHemiGround, skyLerp);
    this.keyLight.color.lerp(_goalKey, skyLerp);

    if (xb.core.scene.background instanceof THREE.Color) {
      xb.core.scene.background.copy(this.curSkyHorizon);
    } else {
      xb.core.scene.background = this.curSkyHorizon.clone();
    }

    const skyKey = `${Math.round(this.curSkyTop.r * 255)},${Math.round(this.curSkyHorizon.g * 255)},${Math.round(this.curSkyBottom.b * 255)}`;
    if (skyKey !== this.lastSkyLerpKey) {
      this.lastSkyLerpKey = skyKey;
      this.skyDome.updateColors(_tmpSkyTop.copy(this.curSkyTop), _tmpSkyHorizon.copy(this.curSkyHorizon), _tmpSkyBottom.copy(this.curSkyBottom));
    }

    // Dynamic environment life: bobbing ByteMon, sparring recoil/knockback, pulsing portals & shockwaves
    for (const c of this.creatures) {
      const spar = this.sparMap.get(c.id);
      if (spar) {
        if (spar.knockVel.lengthSq() > 0.0004) {
          c.root.position.addScaledVector(spar.knockVel, dt);
          spar.knockVel.multiplyScalar(Math.exp(-7.5 * dt));
        }
        c.root.position.x = THREE.MathUtils.damp(c.root.position.x, spar.homePos.x, 4.2, dt);
        c.root.position.z = THREE.MathUtils.damp(c.root.position.z, spar.homePos.z, 4.2, dt);
        if (spar.hitTimer > 0) {
          spar.hitTimer = Math.max(0, spar.hitTimer - dt);
          const flash = Math.sin(spar.hitTimer * 44) * 0.18;
          c.body.scale.set(1 + flash, 1 - flash * 0.85, 1 + flash);
          c.body.rotation.z = Math.sin(spar.hitTimer * 52) * 0.22;
        } else {
          c.body.scale.lerp(_unitScale, 1 - Math.exp(-12 * dt));
          c.body.rotation.z = THREE.MathUtils.damp(c.body.rotation.z, 0, 10, dt);
        }
      }
      c.body.position.y = Math.sin(this.clockTime * 2.2 + c.phase) * 0.14;
      if (c.ringA) c.ringA.rotation.z += dt * 0.9;
      if (c.ringB) c.ringB.rotation.y -= dt * 0.65;
    }

    for (const s of this.shockwaves) {
      if (!s.active) continue;
      s.age += dt;
      const t = s.age / s.maxAge;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        const ease = 1 - Math.pow(1 - t, 3);
        s.mesh.scale.setScalar(0.5 + ease * s.maxScale);
        s.mesh.material.opacity = (1 - t) * 0.88;
      }
    }

    for (const p of this.portals) {
      p.ring.rotation.z += dt * 0.95;
      const pulse = 1 + Math.sin(this.clockTime * 2.8 + p.position.x * 0.3) * 0.04;
      p.ring.scale.setScalar(pulse);
    }
    if (this.hubGlobe) {
      this.hubGlobe.rotation.y += dt * 0.25;
    }
    this.trees.update(this.clockTime);
    this.particles.rotation.y += dt * 0.025;
    this.dust.update(dt);

    const cam = xb.core.camera;
    if (!cam) return;

    if (this.mode === 'title') {
      this.titleAngle += dt * 0.16;
      const rx = Math.sin(this.titleAngle) * 19.5;
      const rz = Math.cos(this.titleAngle) * 19.5;
      cam.position.set(rx, 8.6, rz);
      cam.lookAt(0, 2.3, 0);
      return;
    }

    if (this.questBeacon && this.questBeacon.visible) {
      const pulse = 1 + Math.sin(this.clockTime * 4) * 0.12;
      this.questBeacon.scale.setScalar(pulse);
    }

    // Tick action cooldowns & update button CD styling
    (['strike', 'dash', 'combo', 'slam'] as ActionKind[]).forEach((k) => {
      if (this.actionCooldowns[k] > 0) {
        this.actionCooldowns[k] = Math.max(0, this.actionCooldowns[k] - dt);
      }
      this.actionBtnMap.get(k)?.classList.toggle('on-cd', this.actionCooldowns[k] > 0);
    });

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    let isSprinting = false;
    if (!this.battleUI.isOpen() && !this.modalsUI.isOpen()) {
      let ix = this.touchMove.x;
      let iz = this.touchMove.y;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iz -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iz += 1;

      const manualInput = ix !== 0 || iz !== 0;
      if (manualInput) this.moveGoal = null;
      const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 1.65 : 1.0;

      let moving = false;
      if (manualInput) {
        const len = Math.hypot(ix, iz);
        ix /= len;
        iz /= len;
        const sinY = Math.sin(this.camYaw);
        const cosY = Math.cos(this.camYaw);
        _moveVec.set(ix * cosY + iz * sinY, 0, -ix * sinY + iz * cosY);
        moving = true;
      } else if (this.moveGoal) {
        const gx = this.moveGoal.x - this.playerPos.x;
        const gz = this.moveGoal.z - this.playerPos.z;
        const gd = Math.hypot(gx, gz);
        if (gd > 0.35) {
          _moveVec.set(gx / gd, 0, gz / gd);
          moving = true;
        } else {
          this.moveGoal = null;
        }
      }

      if (moving) {
        isSprinting = sprint > 1.1;
        const speed = 9.5 * sprint * dt;
        this.playerPos.x += _moveVec.x * speed;
        this.playerPos.z += _moveVec.z * speed;

        // Softly keep player inside active biome island
        const dx = this.playerPos.x - activeBiome.center.x;
        const dz = this.playerPos.z - activeBiome.center.z;
        const dist = Math.hypot(dx, dz);
        const maxR = activeBiome.radius - 1.4;
        if (dist > maxR) {
          this.playerPos.x = activeBiome.center.x + (dx / dist) * maxR;
          this.playerPos.z = activeBiome.center.z + (dz / dist) * maxR;
        }

        // Smooth facing yaw + banking tilt when turning sharply
        const targetYaw = Math.atan2(_moveVec.x, _moveVec.z) + Math.PI;
        let yawDiff = targetYaw - this.playerYaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        this.playerYaw += yawDiff * (1 - Math.exp(-12 * dt));
        this.playerRig.body.rotation.y = this.playerYaw;

        const targetBank = THREE.MathUtils.clamp(-yawDiff * 0.32, -0.22, 0.22);
        this.bankAngle = THREE.MathUtils.damp(this.bankAngle, targetBank, 10, dt);
        this.playerRig.body.rotation.z = this.bankAngle;
        this.playerRig.torsoGroup.rotation.x = THREE.MathUtils.damp(
          this.playerRig.torsoGroup.rotation.x,
          isSprinting ? -0.18 : -0.06,
          10,
          dt,
        );

        this.walkPhase += dt * (isSprinting ? 14 : 9.5);
        const swing = Math.sin(this.walkPhase) * (isSprinting ? 0.68 : 0.52);
        this.playerRig.legL.rotation.x = swing;
        this.playerRig.legR.rotation.x = -swing;
        this.playerRig.armL.rotation.x = -swing * 0.85;
        this.playerRig.armR.rotation.x = swing * 0.85;

        this.stepTimer -= dt * (isSprinting ? 1.45 : 1);
        if (this.stepTimer <= 0 && this.playerGrounded) {
          this.audio.playFootstep();
          this.stepTimer = 0.32;
        }
        if (isSprinting && this.playerGrounded) {
          this.dustTimer -= dt;
          if (this.dustTimer <= 0) {
            this.dust.spawnBurst(this.playerPos, 2, false);
            this.dustTimer = 0.085;
          }
        }
      } else {
        this.bankAngle = THREE.MathUtils.damp(this.bankAngle, 0, 10, dt);
        this.playerRig.body.rotation.z = this.bankAngle;
        this.playerRig.torsoGroup.rotation.x = THREE.MathUtils.damp(this.playerRig.torsoGroup.rotation.x, 0, 10, dt);
        const dampLimb = 1 - Math.exp(-10 * dt);
        this.playerRig.legL.rotation.x = THREE.MathUtils.lerp(this.playerRig.legL.rotation.x, 0, dampLimb);
        this.playerRig.legR.rotation.x = THREE.MathUtils.lerp(this.playerRig.legR.rotation.x, 0, dampLimb);
        this.playerRig.armL.rotation.x = THREE.MathUtils.lerp(this.playerRig.armL.rotation.x, Math.sin(this.clockTime * 1.9) * 0.04, dampLimb);
        this.playerRig.armR.rotation.x = THREE.MathUtils.lerp(this.playerRig.armR.rotation.x, -Math.sin(this.clockTime * 1.9) * 0.04, dampLimb);
      }

      // Vertical jump physics + squash & stretch arc
      if (!this.playerGrounded || this.playerVelY > 0) {
        this.playerVelY -= 19.5 * dt;
        this.playerPos.y += this.playerVelY * dt;
        if (this.playerPos.y <= 0) {
          this.playerPos.y = 0;
          this.playerVelY = 0;
          this.playerGrounded = true;
          this.squashY = 0.78;
          this.dust.spawnBurst(this.playerPos, 6, true);
        }
      }
      this.squashY = THREE.MathUtils.damp(this.squashY, 1.0, 12, dt);
      const xz = 1 / Math.sqrt(Math.max(0.5, this.squashY));
      this.playerRig.body.scale.set(xz, this.squashY, xz);

      // Subtle breathing idle on upper torso
      const breath = Math.sin(this.clockTime * 2.4) * 0.025;
      this.playerRig.torsoGroup.position.y = 0.66 + (moving && this.playerGrounded ? Math.abs(Math.sin(this.walkPhase)) * 0.065 : breath);
      this.playerRig.headGroup.rotation.y = Math.sin(this.clockTime * 1.1) * (moving ? 0.03 : 0.08);

      // Apply dash / lunge momentum & keep inside active biome island
      if (this.dashVel.lengthSq() > 0.01) {
        this.playerPos.addScaledVector(this.dashVel, dt);
        this.dashVel.multiplyScalar(Math.exp(-8.8 * dt));
        const dx = this.playerPos.x - activeBiome.center.x;
        const dz = this.playerPos.z - activeBiome.center.z;
        const dist = Math.hypot(dx, dz);
        const maxR = activeBiome.radius - 1.4;
        if (dist > maxR) {
          this.playerPos.x = activeBiome.center.x + (dx / dist) * maxR;
          this.playerPos.z = activeBiome.center.z + (dz / dist) * maxR;
          this.dashVel.set(0, 0, 0);
        }
      }

      // Choreographed Action Sequence poses & timed combo follow-ups
      if (this.actionSeq) {
        const seq = this.actionSeq;
        seq.age += dt;
        const fwd = this.getPlayerForward(_tmpForward);

        if (seq.kind === 'strike') {
          const swing = Math.sin(Math.min(1, seq.age / seq.duration) * Math.PI);
          this.playerRig.armR.rotation.x = -1.65 * swing;
          this.playerRig.armL.rotation.x = 0.45 * swing;
          this.playerRig.torsoGroup.rotation.x = -0.32 * swing;
          this.playerRig.torsoGroup.rotation.y = 0.45 * swing;
        } else if (seq.kind === 'dash') {
          const p = Math.min(1, seq.age / seq.duration);
          this.playerRig.torsoGroup.rotation.x = -0.46 * Math.sin(p * Math.PI);
          this.playerRig.armL.rotation.x = 0.7;
          this.playerRig.armR.rotation.x = 0.7;
          this.playerRig.body.rotation.y = this.playerYaw + p * Math.PI * 2;
        } else if (seq.kind === 'combo') {
          if (seq.stepsFired === 1 && seq.age >= 0.26) {
            seq.stepsFired = 2;
            this.dashVel.addScaledVector(fwd, 7.5);
            this.audio.playPunch(true);
            const h2 = this.applyOverworldHit(5.2, 20, 7.5, 'Combo 2/3 · Rising Uppercut', 0xfb7185, false);
            if (h2 === 0) {
              this.spawnShockwave(this.playerPos.x + fwd.x * 1.3, this.playerPos.z + fwd.z * 1.3, 0xfb7185, 3.3, 0.34);
              this.showCombatToast('Combo 2/3 · Rising Uppercut!', 'crit');
            }
          } else if (seq.stepsFired === 2 && seq.age >= 0.54) {
            seq.stepsFired = 3;
            this.dashVel.addScaledVector(fwd, 8.5);
            this.audio.playSlam();
            this.camShake = Math.max(this.camShake, 0.32);
            this.spawnShockwave(this.playerPos.x + fwd.x * 1.5, this.playerPos.z + fwd.z * 1.5, 0xf43f5e, 5.4, 0.48);
            const h3 = this.applyOverworldHit(6.0, 32, 12.0, 'Combo 3/3 · Overdrive Finisher', 0xf43f5e, true);
            if (h3 === 0) {
              this.showCombatToast('Combo 3/3 · Overdrive Finisher!', 'crit');
            }
          }
          const t = seq.age;
          if (t < 0.26) {
            this.playerRig.armR.rotation.x = -1.75;
            this.playerRig.torsoGroup.rotation.y = 0.55;
          } else if (t < 0.54) {
            this.playerRig.armL.rotation.x = -2.2;
            this.playerRig.torsoGroup.rotation.y = -0.6;
            this.playerRig.torsoGroup.rotation.x = 0.25;
          } else {
            this.playerRig.armL.rotation.x = -1.5;
            this.playerRig.armR.rotation.x = -1.5;
            this.playerRig.torsoGroup.rotation.x = -0.5;
            this.playerRig.torsoGroup.rotation.y = 0;
          }
        } else if (seq.kind === 'slam') {
          if (seq.stepsFired === 0 && (seq.age >= 0.34 || (seq.age > 0.14 && this.playerGrounded))) {
            seq.stepsFired = 1;
            this.playerPos.y = 0;
            this.playerVelY = 0;
            this.playerGrounded = true;
            this.squashY = 0.68;
            this.audio.playSlam();
            this.camShake = Math.max(this.camShake, 0.4);
            this.spawnShockwave(this.playerPos.x, this.playerPos.z, 0xa78bfa, 6.8, 0.56);
            this.dust.spawnBurst(this.playerPos, 14, true);
            const hs = this.applyOverworldHit(6.8, 36, 13.0, 'Pulse Slam', 0xa78bfa, true);
            if (hs === 0) {
              this.showCombatToast('Pulse Slam Shockwave!', 'crit');
            }
          }
          const slamAmt = seq.stepsFired === 0 ? -0.4 : -0.6;
          this.playerRig.armL.rotation.x = -2.4 * Math.abs(slamAmt);
          this.playerRig.armR.rotation.x = -2.4 * Math.abs(slamAmt);
          this.playerRig.torsoGroup.rotation.x = slamAmt;
        }

        if (seq.age >= seq.duration) {
          this.actionSeq = null;
          this.playerRig.torsoGroup.rotation.y = 0;
          this.playerRig.body.rotation.y = this.playerYaw;
        }
      } else {
        this.playerRig.torsoGroup.rotation.y = THREE.MathUtils.damp(this.playerRig.torsoGroup.rotation.y, 0, 12, dt);
      }

      // Ground contact shadow stays anchored at y=0 and scales subtly with height
      this.playerRig.shadow.position.y = -this.playerPos.y + 0.025;
      this.playerRig.shadow.scale.setScalar(Math.max(0.55, 1 - this.playerPos.y * 0.14));

      this.playerRig.root.position.copy(this.playerPos);

      // Moving shadow frustum follows player snapped to texel increments
      const texelWorld = 44 / (this.keyLight.shadow.mapSize.x || 1024);
      const sx = Math.round(this.playerPos.x / texelWorld) * texelWorld;
      const sz = Math.round(this.playerPos.z / texelWorld) * texelWorld;
      this.keyLight.target.position.set(sx, 0, sz);
      this.keyLight.position.set(sx + _shadowOffset.x, _shadowOffset.y, sz + _shadowOffset.z);

      // Proximity check for interact prompt
      let best: { kind: 'bytemon' | 'portal'; id: string; label: string; d: number } | null = null;
      for (const c of this.creatures) {
        if (c.spec.biome !== this.save.currentBiome) continue;
        const d = c.root.position.distanceTo(this.playerPos);
        if (d < 4.5 && (!best || d < best.d)) {
          best = { kind: 'bytemon', id: c.id, label: `[E] Battle ${c.spec.name}`, d };
        }
      }
      for (const p of this.portals) {
        const worldPos = p.ring.parent!.getWorldPosition(_tmpPortalPos);
        const d = worldPos.distanceTo(this.playerPos);
        if (d < 4.5 && (!best || d < best.d)) {
          best = { kind: 'portal', id: p.targetBiome, label: `[E] Enter ${BIOMES[p.targetBiome].shortName}`, d };
        }
      }
      this.nearbyInteract = best ? { kind: best.kind, id: best.id, label: best.label } : null;
      if (this.nearbyInteract) {
        this.promptBtn.textContent = this.nearbyInteract.label;
        this.promptBtn.classList.remove('hidden');
      } else {
        this.promptBtn.classList.add('hidden');
      }
    }

    // Spring-damped third-person camera with orbit inertia, wheel zoom & sprint FOV kick
    if (!xb.core.renderer?.xr.isPresenting) {
      if (!this.isDragging) {
        this.camYaw += this.camYawVel;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + this.camPitchVel, 0.2, 0.94);
        const inertiaDamp = Math.exp(-8.5 * dt);
        this.camYawVel *= inertiaDamp;
        this.camPitchVel *= inertiaDamp;
      }
      this.camDist = THREE.MathUtils.damp(this.camDist, this.camDistTarget, 8.0, dt);

      const horiz = Math.cos(this.camPitch) * this.camDist;
      const vert = Math.sin(this.camPitch) * this.camDist + 1.85;
      _targetCamPos.set(
        this.playerPos.x + Math.sin(this.camYaw) * horiz,
        vert + this.playerPos.y * 0.45,
        this.playerPos.z + Math.cos(this.camYaw) * horiz,
      );
      _targetLook.set(this.playerPos.x, 1.85 + this.playerPos.y * 0.55, this.playerPos.z);

      cam.position.x = THREE.MathUtils.damp(cam.position.x, _targetCamPos.x, 9.0, dt);
      cam.position.y = THREE.MathUtils.damp(cam.position.y, _targetCamPos.y, 9.0, dt);
      cam.position.z = THREE.MathUtils.damp(cam.position.z, _targetCamPos.z, 9.0, dt);
      if (this.camShake > 0.005) {
        cam.position.x += (Math.random() - 0.5) * this.camShake;
        cam.position.y += (Math.random() - 0.5) * this.camShake * 0.7;
        this.camShake = Math.max(0, this.camShake - dt * 1.45);
      }
      cam.lookAt(_targetLook);

      if ((cam as THREE.PerspectiveCamera).isPerspectiveCamera) {
        const pCam = cam as THREE.PerspectiveCamera;
        const targetFov = isSprinting ? 63 : 58;
        if (Math.abs(pCam.fov - targetFov) > 0.05) {
          pCam.fov = THREE.MathUtils.damp(pCam.fov, targetFov, 7.5, dt);
          pCam.updateProjectionMatrix();
        }
      }
    }

    this.drawMinimap();
  }

  dispose() {
    if (this.combatToastTimer !== null) window.clearTimeout(this.combatToastTimer);
    for (const s of this.shockwaves) {
      s.mesh.geometry.dispose();
      s.mesh.material.dispose();
    }
    this.audio.dispose();
    this.envRT?.dispose();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  xb.add(new ByteMonGame());
  const options = new xb.Options();
  options.enableVR();
  options.simulator.instructions.overlayEnabled = false;
  void xb.init(options);
});
