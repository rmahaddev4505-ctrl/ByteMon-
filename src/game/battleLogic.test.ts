import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPlayerStrike,
  attemptByteBallCapture,
  calculateCaptureChance,
  calculateLevel,
  createBattleSession,
  evaluateSalaryReadiness,
  validateCodeStrike,
  xpForNextLevel,
} from './battleLogic.ts';
import { ALL_BYTEMON, getByteMonById } from '../data/bytemonData.ts';
import { createAcademyDatabase } from '../utils/sqlEngine.ts';

describe('ByteMon Battle & Progression Logic', () => {
  it('computes levels and XP thresholds monotonically', () => {
    assert.equal(calculateLevel(0), 1);
    assert.equal(calculateLevel(140), 2);
    assert.equal(calculateLevel(560), 3);
    assert.ok(xpForNextLevel(2) > xpForNextLevel(1));
  });

  it('increases capture chance as enemy HP drops', () => {
    const full = calculateCaptureChance(100, 100, 'wild');
    const low = calculateCaptureChance(10, 100, 'wild');
    const boss = calculateCaptureChance(100, 100, 'boss');
    assert.ok(low > full);
    assert.ok(full > boss);
  });

  it('validates live SQL Code Strike challenges against academy tables', () => {
    const primarkey = getByteMonById('primarkey')!;
    const okRes = validateCodeStrike(
      primarkey.codeChallenge,
      primarkey.codeChallenge.sampleSolution,
      createAcademyDatabase(),
    );
    assert.equal(okRes.passed, true);
    assert.equal(okRes.scoreRatio, 1);

    const badRes = validateCodeStrike(
      primarkey.codeChallenge,
      'SELECT name FROM students;',
      createAcademyDatabase(),
    );
    assert.equal(badRes.passed, false);
    assert.ok(badRes.scoreRatio < 1);
  });

  it('validates Python / JS / Java sample solutions via token/regex checks', () => {
    for (const spec of ALL_BYTEMON) {
      const res = validateCodeStrike(
        spec.codeChallenge,
        spec.codeChallenge.sampleSolution,
        createAcademyDatabase(),
      );
      assert.equal(
        res.passed,
        true,
        `Sample solution failed for ${spec.id} (${spec.codeChallenge.language}): ${res.diffLines.join('; ')}`,
      );
    }
  });

  it('applies combo damage, crits, misses, and ByteBall capture', () => {
    const spec = getByteMonById('joinix')!;
    let session = createBattleSession(spec, 1);

    session = applyPlayerStrike(session, 'label', true);
    assert.ok(session.enemyHp < spec.maxHp);
    assert.equal(session.combo, 1);
    assert.equal(session.lastResult, 'hit');

    const beforeMissHp = session.playerHp;
    session = applyPlayerStrike(session, 'code', false);
    assert.equal(session.combo, 0);
    assert.ok(session.playerHp < beforeMissHp);

    const escaped = attemptByteBallCapture(session, 0.99);
    assert.equal(escaped.caught, false);

    session = applyPlayerStrike(session, 'debug', true, true);
    assert.equal(session.lastResult, 'crit');

    const caught = attemptByteBallCapture(session, 0.99);
    assert.equal(caught.caught, true);
    assert.equal(caught.nextState.status, 'captured');
  });

  it('evaluates salary readiness tiers correctly', () => {
    assert.equal(evaluateSalaryReadiness([], 0, false).estimate, '$0–$1,200/mo');
    const ready = evaluateSalaryReadiness(
      ['Schema Crystal Badge', 'PySpire Badge', 'DOM Beacon Badge', 'JVM Fortress Badge', 'Apex Engineer Badge'],
      18,
      true,
    );
    assert.equal(ready.estimate, '$4,000–$5,000/mo');
    assert.equal(ready.tier, 'AI Engineer Ready');
  });
});
