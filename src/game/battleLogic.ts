import type { BattleMode, BattleSessionState, ByteMonSpec, CodeChallenge, SqlTable } from '../types';
import { createAcademyDatabase, executeSql } from '../utils/sqlEngine';

export interface CodeValidationResult {
  passed: boolean;
  scoreRatio: number; // 0..1
  summary: string;
  diffLines: string[];
  sqlResult?: ReturnType<typeof executeSql>;
}

export function calculateLevel(xp: number): number {
  return Math.max(1, Math.floor(Math.sqrt(Math.max(0, xp) / 140)) + 1);
}

export function xpForNextLevel(level: number): number {
  return level * level * 140;
}

export function calculatePlayerMaxHp(level: number): number {
  return 100 + (level - 1) * 14;
}

export function calculateCaptureChance(enemyHp: number, enemyMaxHp: number, rarity: ByteMonSpec['rarity']): number {
  const hpRatio = Math.max(0, Math.min(1, enemyHp / Math.max(1, enemyMaxHp)));
  const base = rarity === 'boss' ? 0.15 : rarity === 'gym' ? 0.25 : rarity === 'elite' ? 0.35 : 0.45;
  const weakenBonus = (1 - hpRatio) * 0.65;
  return Math.min(0.98, Math.max(0.12, base + weakenBonus));
}

export function createBattleSession(byteMon: ByteMonSpec, playerLevel: number): BattleSessionState {
  const playerMaxHp = calculatePlayerMaxHp(playerLevel);
  return {
    byteMon,
    enemyHp: byteMon.maxHp,
    enemyMaxHp: byteMon.maxHp,
    playerHp: playerMaxHp,
    playerMaxHp,
    activeMode: 'label',
    turn: 1,
    status: 'active',
    log: `Wild ${byteMon.name} appeared! Use Label Match, Code Strike, or Debug Boss Fix to weaken & capture it.`,
    lastResult: 'none',
    lastExplanationEli5: byteMon.cheatSheet.eli5,
    lastExplanationPro: byteMon.cheatSheet.pro,
    combo: 0,
    solvedModes: [],
  };
}

export function validateCodeStrike(
  challenge: CodeChallenge,
  userCode: string,
  seededDb?: Record<string, SqlTable>,
): CodeValidationResult {
  const trimmed = userCode.trim();
  if (!trimmed) {
    return {
      passed: false,
      scoreRatio: 0,
      summary: 'Write your code or SQL query before striking.',
      diffLines: ['Expected non-empty solution.'],
    };
  }

  if (challenge.language === 'sql') {
    const db = seededDb ?? createAcademyDatabase();
    const res = executeSql(trimmed, db);
    if (!res.ok) {
      return {
        passed: false,
        scoreRatio: 0.1,
        summary: `SQL Error: ${res.message}`,
        diffLines: [`✗ ${res.error ?? res.message}`],
        sqlResult: res,
      };
    }

    const diffs: string[] = [];
    let checks = 0;
    let passedChecks = 0;

    if (challenge.expectedSqlRows !== undefined) {
      checks++;
      if (res.rowCount === challenge.expectedSqlRows) {
        passedChecks++;
        diffs.push(`✓ Row count matched: ${res.rowCount}`);
      } else {
        diffs.push(`✗ Row count mismatch: got ${res.rowCount}, expected ${challenge.expectedSqlRows}`);
      }
    }

    if (challenge.expectedSqlCols && challenge.expectedSqlCols.length > 0) {
      const lowerCols = res.columns.map((c) => c.toLowerCase());
      for (const expectedCol of challenge.expectedSqlCols) {
        checks++;
        if (lowerCols.includes(expectedCol.toLowerCase())) {
          passedChecks++;
          diffs.push(`✓ Column present: ${expectedCol}`);
        } else {
          diffs.push(`✗ Missing column: ${expectedCol} (got: ${res.columns.join(', ')})`);
        }
      }
    }

    if (challenge.expectedSqlContains && challenge.expectedSqlContains.length > 0) {
      const flat = JSON.stringify(res.rows).toLowerCase();
      for (const token of challenge.expectedSqlContains) {
        checks++;
        if (flat.includes(token.toLowerCase())) {
          passedChecks++;
          diffs.push(`✓ Output includes "${token}"`);
        } else {
          diffs.push(`✗ Expected output to include "${token}"`);
        }
      }
    }

    const ratio = checks === 0 ? 1 : passedChecks / checks;
    const passed = ratio >= 1;
    return {
      passed,
      scoreRatio: ratio,
      summary: passed
        ? `SQL Strike hit! ${res.rowCount} row(s) passed all assertions.`
        : `Query ran (${res.rowCount} rows), but ${checks - passedChecks} assertion(s) failed.`,
      diffLines: diffs,
      sqlResult: res,
    };
  }

  // Non-SQL AST-style token & regex validation
  const tokens = challenge.requiredTokens ?? [];
  const diffs: string[] = [];
  let hits = 0;
  for (const t of tokens) {
    const ok = t.isRegex
      ? new RegExp(t.pattern, 'is').test(trimmed)
      : trimmed.toLowerCase().includes(t.pattern.toLowerCase());
    if (ok) {
      hits++;
      diffs.push(`✓ Check passed: ${t.label}`);
    } else {
      diffs.push(`✗ Missing requirement: ${t.label}`);
    }
  }
  const ratio = tokens.length === 0 ? 1 : hits / tokens.length;
  const passed = ratio >= 1;
  return {
    passed,
    scoreRatio: ratio,
    summary: passed
      ? `Code Strike verified! All ${tokens.length} checks passed.`
      : `${hits}/${tokens.length} checks passed. Check the diff below.`,
    diffLines: diffs,
  };
}

export function applyPlayerStrike(
  state: BattleSessionState,
  mode: BattleMode,
  success: boolean,
  isCrit = false,
  customMessage?: string,
  eli5?: string,
  pro?: string,
): BattleSessionState {
  if (state.status !== 'active') return state;
  const next = { ...state, solvedModes: [...state.solvedModes] };
  next.turn++;

  if (success) {
    next.combo = state.combo + 1;
    const modeBase = mode === 'debug' ? 54 : mode === 'code' ? 46 : 36;
    const repeatScale = state.solvedModes.includes(mode) ? 0.65 : 1.0;
    const comboBonus = Math.min(18, (next.combo - 1) * 6);
    const critMult = isCrit || mode === 'debug' ? 1.25 : 1.0;
    const dmg = Math.round((modeBase * repeatScale + comboBonus) * critMult);
    next.enemyHp = Math.max(0, state.enemyHp - dmg);
    if (!next.solvedModes.includes(mode)) next.solvedModes.push(mode);
    next.lastResult = isCrit || mode === 'debug' ? 'crit' : 'hit';
    next.lastExplanationEli5 = eli5 ?? state.byteMon.cheatSheet.eli5;
    next.lastExplanationPro = pro ?? state.byteMon.cheatSheet.pro;
    next.log =
      customMessage ??
      `${mode.toUpperCase()} Strike dealt ${dmg} damage! ${next.enemyHp <= 0 ? `${state.byteMon.name} is weakened and ready to capture!` : ''}`;
    if (next.enemyHp <= 0) {
      next.status = 'won';
      next.log = `${state.byteMon.name} defeated! Claim your XP & add it to your ByteDex!`;
    }
  } else {
    next.combo = 0;
    const counterDmg = Math.max(8, state.byteMon.attackPower - (next.solvedModes.length * 2));
    next.playerHp = Math.max(0, state.playerHp - counterDmg);
    next.lastResult = 'miss';
    next.lastExplanationEli5 = eli5 ?? state.byteMon.cheatSheet.eli5;
    next.lastExplanationPro = pro ?? state.byteMon.cheatSheet.pro;
    next.log =
      customMessage ??
      `Strike missed! ${state.byteMon.name} countered for ${counterDmg} damage. Read the feedback & retry!`;
    if (next.playerHp <= 0) {
      next.status = 'lost';
      next.log = `Your focus meter hit 0! Recharge at the Campus Hub and challenge ${state.byteMon.name} again.`;
    }
  }
  return next;
}

export function attemptByteBallCapture(
  state: BattleSessionState,
  roll: number = Math.random(),
): { nextState: BattleSessionState; caught: boolean; chance: number } {
  const chance = calculateCaptureChance(state.enemyHp, state.enemyMaxHp, state.byteMon.rarity);
  if (state.status !== 'active' && state.status !== 'won') {
    return { nextState: state, caught: false, chance };
  }
  if (state.status === 'won' || roll <= chance) {
    return {
      caught: true,
      chance,
      nextState: {
        ...state,
        status: 'captured',
        lastResult: 'caught',
        log: `Gotcha! ${state.byteMon.name} was captured and logged in your ByteDex!`,
      },
    };
  }
  const counterDmg = Math.max(6, Math.round(state.byteMon.attackPower * 0.6));
  const playerHp = Math.max(0, state.playerHp - counterDmg);
  return {
    caught: false,
    chance,
    nextState: {
      ...state,
      turn: state.turn + 1,
      playerHp,
      combo: 0,
      status: playerHp <= 0 ? 'lost' : 'active',
      lastResult: 'catch-fail',
      log: `Almost! ${state.byteMon.name} broke free (${Math.round(chance * 100)}% odds) and dealt ${counterDmg} damage. Weaken it further!`,
    },
  };
}

export function evaluateSalaryReadiness(badges: string[], capturedCount: number, bossDefeated: boolean): {
  estimate: string;
  tier: string;
  percent: number;
} {
  const score = Math.min(100, badges.length * 14 + Math.min(18, capturedCount) * 1.4 + (bossDefeated ? 15 : 0));
  if (score >= 90 || bossDefeated) {
    return { estimate: '$4,000–$5,000/mo', tier: 'AI Engineer Ready', percent: Math.round(score) };
  }
  if (score >= 65) {
    return { estimate: '$3,000–$4,200/mo', tier: 'Mid-Level Systems Builder', percent: Math.round(score) };
  }
  if (score >= 40) {
    return { estimate: '$2,000–$3,000/mo', tier: 'Junior Full-Stack / Data Dev', percent: Math.round(score) };
  }
  if (score >= 20) {
    return { estimate: '$1,200–$2,000/mo', tier: 'Apprentice Coder', percent: Math.round(score) };
  }
  return { estimate: '$0–$1,200/mo', tier: 'Zero-Code Rookie', percent: Math.round(score) };
}
