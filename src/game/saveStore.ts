import type { GameSaveState } from '../types';

const STORAGE_KEY = 'bytemon_academy_save_v1';
const IDB_NAME = 'bytemon_academy_db';
const IDB_STORE = 'saves';
const IDB_KEY = 'primary_slot';

export function createDefaultSave(): GameSaveState {
  return {
    version: 2,
    playerName: 'Rookie Engineer',
    xp: 0,
    level: 1,
    byteBalls: 18,
    capturedIds: [],
    defeatedIds: [],
    badges: [],
    currentBiome: 'hub',
    explanationMode: 'eli5',
    graphicsQuality: 'smooth',
    muted: false,
    musicEnabled: true,
    streak: 0,
    totalCorrect: 0,
    totalAttempts: 0,
    bossDefeated: false,
    completedDeliverables: [],
    weakSkills: [],
    customNotes: {},
    lastSavedAt: new Date().toISOString(),
  };
}

function openSaveDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function mergeSave(parsed: Partial<GameSaveState> | null | undefined): GameSaveState {
  const base = createDefaultSave();
  if (!parsed || typeof parsed !== 'object') return base;
  return {
    ...base,
    ...parsed,
    weakSkills: Array.isArray(parsed.weakSkills) ? parsed.weakSkills : [],
    customNotes: parsed.customNotes && typeof parsed.customNotes === 'object' ? parsed.customNotes : {},
    completedDeliverables: Array.isArray(parsed.completedDeliverables) ? parsed.completedDeliverables : [],
    capturedIds: Array.isArray(parsed.capturedIds) ? parsed.capturedIds : [],
    defeatedIds: Array.isArray(parsed.defeatedIds) ? parsed.defeatedIds : [],
    badges: Array.isArray(parsed.badges) ? parsed.badges : [],
  };
}

export function loadSave(): GameSaveState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    return mergeSave(JSON.parse(raw) as Partial<GameSaveState>);
  } catch {
    return createDefaultSave();
  }
}

export async function hydrateSaveFromIndexedDb(): Promise<GameSaveState | null> {
  const db = await openSaveDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => {
        db.close();
        resolve(req.result ? mergeSave(req.result as Partial<GameSaveState>) : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function writeSaveToIndexedDb(state: GameSaveState): Promise<void> {
  const db = await openSaveDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(state, IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export function persistSave(state: GameSaveState): void {
  state.lastSavedAt = new Date().toISOString();
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode failures
  }
  void writeSaveToIndexedDb({ ...state });
}

export function exportSaveToJson(state: GameSaveState): string {
  return JSON.stringify(state, null, 2);
}

export function importSaveFromJson(raw: string): GameSaveState | null {
  try {
    const parsed = JSON.parse(raw) as Partial<GameSaveState>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.xp !== 'number' && !Array.isArray(parsed.capturedIds)) return null;
    const merged = mergeSave(parsed);
    persistSave(merged);
    return merged;
  } catch {
    return null;
  }
}

export function resetSave(): GameSaveState {
  const fresh = createDefaultSave();
  persistSave(fresh);
  return fresh;
}
