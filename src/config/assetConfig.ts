import postgresGolemImg from '../assets/images/postgres_cyber_golem_1798125634338.jpg';
import aiDragonFortressImg from '../assets/images/ai_dragon_fortress_1798125641038.jpg';
import sqlCavernsEnvImg from '../assets/images/sql_caverns_env_1798135335221.jpg';
import pythonPeaksEnvImg from '../assets/images/python_peaks_env_1798135333328.jpg';
import webHarborEnvImg from '../assets/images/web_harbor_env_1798135334741.jpg';
import systemsCitadelEnvImg from '../assets/images/systems_citadel_env_1798135334947.jpg';
import aiApexEnvImg from '../assets/images/ai_apex_env_1798135335804.jpg';
import sqlHydraBossImg from '../assets/images/sql_hydra_boss_1798135360831.jpg';
import pythonSerpentBossImg from '../assets/images/python_serpent_boss_1798135361953.jpg';
import webKrakenBossImg from '../assets/images/web_kraken_boss_1798135362564.jpg';
import javaGolemBossImg from '../assets/images/java_golem_boss_1798135360560.jpg';
import aiDragonBossImg from '../assets/images/ai_dragon_boss_1798135362019.jpg';

/**
 * Pre-Rendered Asset Pipeline Manifest (Nano Banana 2.0 & OmniFlash Ready).
 * Includes bundled key art generated offline plus slots for additional .png/.webp portraits
 * and .mp4/.webm cutscenes. Missing entries fall back automatically to procedural 3D/SVG art.
 */

export interface AssetManifest {
  enableExternalAssets: boolean;
  portraitsBasePath: string;
  texturesBasePath: string;
  cutscenes: {
    intro: string | null;
    bossIntro: string | null;
    victory: string | null;
  };
  keyArt: {
    bossFortress: string;
    sqlGolem: string;
  };
  biomeEnvs: Record<string, string>;
  portraits: Record<string, string>;
  textures: {
    campusStone: string | null;
    sqlCrystal: string | null;
    webBoardwalk: string | null;
    citadelBrick: string | null;
    apexCircuit: string | null;
  };
}

export const GLOBAL_STYLE_SUFFIX =
  'stylized Roblox-plus Nintendo Switch collectible vinyl figurine PBR aesthetic, smooth micro-beveled edges, subtle clearcoat specular sheen (roughness 0.32), soft subsurface scattering on glowing cores, 50mm studio lens, crisp rim light, isolated on flat #090D16 obsidian background, Octane/Blender Cycles clean render';

export const GLOBAL_NEGATIVE_PROMPT =
  'text, watermark, UI, HUD, photorealistic skin, sharp 90-degree blocky Minecraft edges, blurry, low-res';

export const ASSET_CONFIG: AssetManifest = {
  enableExternalAssets: true,
  portraitsBasePath: '/assets/portraits',
  texturesBasePath: '/assets/textures',
  cutscenes: {
    intro: null,
    bossIntro: null,
    victory: null,
  },
  keyArt: {
    bossFortress: aiDragonFortressImg,
    sqlGolem: sqlHydraBossImg,
  },
  biomeEnvs: {
    sql: sqlCavernsEnvImg,
    python: pythonPeaksEnvImg,
    web: webHarborEnvImg,
    java: systemsCitadelEnvImg,
    ai: aiApexEnvImg,
  },
  portraits: {
    indexlord: sqlHydraBossImg,
    primarkey: postgresGolemImg,
    asynchydra: pythonSerpentBossImg,
    eventweaver: webKrakenBossImg,
    jvmwarden: javaGolemBossImg,
    autoslop: aiDragonBossImg,
  },
  textures: {
    campusStone: null,
    sqlCrystal: null,
    webBoardwalk: null,
    citadelBrick: null,
    apexCircuit: null,
  },
};

export interface CreatorAssetOverride {
  spriteUrl?: string;
  modelUrl?: string;
  introVideoUrl?: string;
  fileName?: string;
}

const runtimeOverrides = new Map<string, CreatorAssetOverride>();

export const ASSET_MANIFEST = {
  manifestVersion: '2.0',
  bytemon: ASSET_CONFIG.portraits,
  biomes: ASSET_CONFIG.biomeEnvs,
  cutscenes: {
    introVideoUrl: ASSET_CONFIG.cutscenes.intro,
    bossCutsceneUrl: ASSET_CONFIG.cutscenes.bossIntro,
    victoryVideoUrl: ASSET_CONFIG.cutscenes.victory,
  },
  textures: ASSET_CONFIG.textures,
};

export function setCustomAssetOverride(targetId: string, override: CreatorAssetOverride): void {
  const prev = runtimeOverrides.get(targetId) ?? {};
  runtimeOverrides.set(targetId, { ...prev, ...override });
}

export function clearCustomAssetOverride(targetId: string): void {
  const prev = runtimeOverrides.get(targetId);
  if (prev?.spriteUrl?.startsWith('blob:')) URL.revokeObjectURL(prev.spriteUrl);
  if (prev?.modelUrl?.startsWith('blob:')) URL.revokeObjectURL(prev.modelUrl);
  if (prev?.introVideoUrl?.startsWith('blob:')) URL.revokeObjectURL(prev.introVideoUrl);
  runtimeOverrides.delete(targetId);
}

export function getCustomAssetOverride(targetId: string): CreatorAssetOverride | undefined {
  return runtimeOverrides.get(targetId);
}

export function listCustomAssetOverrides(): Array<[string, CreatorAssetOverride]> {
  return Array.from(runtimeOverrides.entries());
}

export function resolveBiomeEnvUrl(biomeId: string): string | null {
  return ASSET_CONFIG.biomeEnvs[biomeId] ?? null;
}

export function resolvePortraitUrl(byteMonId: string): string | null {
  const override = runtimeOverrides.get(byteMonId)?.spriteUrl;
  if (override) return override;
  if (!ASSET_CONFIG.enableExternalAssets) return null;
  return ASSET_CONFIG.portraits[byteMonId] ?? null;
}

export function resolveCutsceneUrl(key: keyof AssetManifest['cutscenes'], targetId = 'autoslop'): string | null {
  const override = runtimeOverrides.get(targetId)?.introVideoUrl;
  if (override) return override;
  if (!ASSET_CONFIG.enableExternalAssets) return null;
  return ASSET_CONFIG.cutscenes[key];
}
