export type BiomeId = 'hub' | 'sql' | 'python' | 'web' | 'java' | 'ai';

export type BattleMode = 'label' | 'code' | 'debug';

export type ExplanationMode = 'eli5' | 'pro';

export type GraphicsQuality = 'smooth' | 'high' | 'battery';

export type ByteMonRarity = 'wild' | 'elite' | 'gym' | 'boss';

export type ByteMonArchetype =
  | 'crystal'
  | 'tablet'
  | 'vault'
  | 'serpent'
  | 'hydra'
  | 'phoenix'
  | 'beacon'
  | 'prism'
  | 'crawler'
  | 'golem'
  | 'sentinel'
  | 'citadel'
  | 'neural'
  | 'obelisk'
  | 'agent'
  | 'overlord';

export interface BiomeConfig {
  id: BiomeId;
  name: string;
  shortName: string;
  subtitle: string;
  badgeName: string;
  badgeColor: string;
  trackLabel: string;
  salaryMilestone: string;
  skyTop: number;
  skyHorizon: number;
  fogColor: number;
  fogDensity: number;
  groundColor: number;
  accentColor: number;
  accentHex: string;
  keyLightColor: number;
  hemiSky: number;
  hemiGround: number;
  center: { x: number; z: number };
  radius: number;
  portalPos?: { x: number; z: number };
  spawnPos: { x: number; z: number };
  gymLeaderId: string | null;
}

export interface LabelSlot {
  id: string;
  x: number; // percentage 0..100
  y: number; // percentage 0..100
  prompt: string;
  answer: string;
}

export interface LabelChallenge {
  id: string;
  title: string;
  subtitle: string;
  diagramType: 'er' | 'rag' | 'sql-order' | 'box-model' | 'dom-event' | 'jvm' | 'python-mem' | 'http';
  slots: LabelSlot[];
  bank: string[];
  eli5: string;
  pro: string;
}

export interface CodeChallenge {
  id: string;
  language: 'sql' | 'python' | 'javascript' | 'html' | 'css' | 'java';
  title: string;
  prompt: string;
  starterCode: string;
  hint: string;
  expectedSqlRows?: number;
  expectedSqlCols?: string[];
  expectedSqlContains?: string[];
  /** Pattern checks for non-SQL AST-style validation */
  requiredTokens?: Array<{ pattern: string; label: string; isRegex?: boolean }>;
  sampleSolution: string;
  eli5: string;
  pro: string;
}

export interface DebugOption {
  id: string;
  label: string;
  detail: string;
  correct: boolean;
}

export interface DebugChallenge {
  id: string;
  title: string;
  severity: 'HIGH' | 'CRITICAL' | 'SEV-1';
  symptom: string;
  logSnippet: string;
  question: string;
  options: DebugOption[];
  eli5: string;
  pro: string;
}

export interface ByteMonSpec {
  id: string;
  number: number;
  name: string;
  title: string;
  biome: Exclude<BiomeId, 'hub'>;
  rarity: ByteMonRarity;
  archetype: ByteMonArchetype;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  track: string;
  maxHp: number;
  attackPower: number;
  xpReward: number;
  worldOffset: { x: number; z: number };
  cheatSheet: {
    eli5: string;
    pro: string;
    snippetLang: string;
    snippet: string;
    keyPoints: string[];
    careerValue: string;
  };
  labelChallenge: LabelChallenge;
  codeChallenge: CodeChallenge;
  debugChallenge: DebugChallenge;
}

export interface RoadmapStep {
  id: string;
  month: string;
  title: string;
  targetBiome: BiomeId;
  salaryBand: string;
  skills: string[];
  deliverable: string;
  requiredBadge?: string;
}

export interface WeakSkillEntry {
  key: string; // `${byteMonId}:${mode}`
  byteMonId: string;
  byteMonName: string;
  biome: Exclude<BiomeId, 'hub'>;
  mode: BattleMode;
  misses: number;
  lastMissedAt: string;
}

export interface PortfolioCapstone {
  id: string;
  title: string;
  targetBand: string;
  stack: string;
  architecture: string;
  whyClientsPay: string;
}

export interface GameSaveState {
  version: number;
  playerName: string;
  xp: number;
  level: number;
  byteBalls: number;
  capturedIds: string[];
  defeatedIds: string[];
  badges: string[];
  currentBiome: BiomeId;
  explanationMode: ExplanationMode;
  graphicsQuality: GraphicsQuality;
  muted: boolean;
  musicEnabled: boolean;
  streak: number;
  totalCorrect: number;
  totalAttempts: number;
  bossDefeated: boolean;
  completedDeliverables: string[];
  weakSkills: WeakSkillEntry[];
  customNotes: Record<string, string>;
  lastSavedAt: string;
}

export interface BattleSessionState {
  byteMon: ByteMonSpec;
  enemyHp: number;
  enemyMaxHp: number;
  playerHp: number;
  playerMaxHp: number;
  activeMode: BattleMode;
  turn: number;
  status: 'active' | 'captured' | 'won' | 'lost';
  log: string;
  lastResult: 'none' | 'hit' | 'crit' | 'miss' | 'catch-fail' | 'caught';
  lastExplanationEli5: string;
  lastExplanationPro: string;
  combo: number;
  solvedModes: BattleMode[];
}

export interface SqlTable {
  name: string;
  columns: string[];
  rows: Array<Record<string, string | number | null>>;
}

export interface SqlExecutionResult {
  ok: boolean;
  columns: string[];
  rows: Array<Record<string, string | number | null>>;
  rowCount: number;
  message: string;
  error?: string;
  affectedRows?: number;
}
