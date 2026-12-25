import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCodeBricks,
  buildGuidedStarter,
  evaluateBrickOrder,
  getAnalogyCard,
  getCoachHint,
  highlightJargonHtml,
  lookupJargon,
} from './learningScaffold';
import { ALL_BYTEMON } from './bytemonData';

test('jargon lookup finds terms case-insensitively and escapes HTML against XSS', () => {
  const pk = lookupJargon('primary key');
  assert.ok(pk && pk.definition.toLowerCase().includes('unique id'));

  const rendered = highlightJargonHtml('Use <script>alert(1)</script> with a Primary Key and JOIN.');
  assert.equal(rendered.includes('<script>'), false);
  assert.ok(rendered.includes('&lt;script&gt;'));
  assert.ok(rendered.includes('data-jargon="Primary Key"'));
  assert.ok(rendered.includes('data-jargon="JOIN"'));
});

test('every ByteMon produces an everyday analogy card and Parsons code bricks with a decoy', () => {
  for (const bm of ALL_BYTEMON) {
    const card = getAnalogyCard(bm);
    assert.ok(card.headline.length > 5);
    assert.equal(card.steps.length, 3);
    assert.ok(card.paycheckTag.includes('$'));

    const { bricks, correctIds } = buildCodeBricks(bm.codeChallenge);
    assert.ok(correctIds.length >= 1);
    assert.ok(bricks.some((b) => b.isDecoy), `Expected decoy brick for ${bm.id}`);
  }
});

test('evaluateBrickOrder grades exact match and flags wrong positions', () => {
  const ok = evaluateBrickOrder(['b-0', 'b-1', 'b-2'], ['b-0', 'b-1', 'b-2']);
  assert.equal(ok.passed, true);
  assert.equal(ok.matchedCount, 3);

  const partial = evaluateBrickOrder(['b-0', 'b-1', 'b-2'], ['b-0', 'b-decoy', 'b-2']);
  assert.equal(partial.passed, false);
  assert.equal(partial.matchedCount, 2);
  assert.equal(partial.firstWrongIndex, 1);
});

test('buildGuidedStarter masks one key keyword for beginners without losing original token', () => {
  const sqlMon = ALL_BYTEMON.find((m) => m.codeChallenge.language === 'sql')!;
  const guided = buildGuidedStarter(sqlMon.codeChallenge);
  assert.ok(guided.guidedCode.includes('___'));
  assert.ok(guided.targetToken.length > 0);
});

test('3-tier Professor Byte coach gives progressive hints and queues bonus round on tier 3', () => {
  const sqlMon = ALL_BYTEMON.find((m) => m.codeChallenge.language === 'sql')!;
  const h1 = getCoachHint(1, sqlMon, 'code');
  const h2 = getCoachHint(2, sqlMon, 'code', 'SELECT * FROM students');
  const h3 = getCoachHint(3, sqlMon, 'code');

  assert.equal(h1.tier, 1);
  assert.equal(h2.tier, 2);
  assert.ok(h2.message.length > 10);
  assert.equal(h3.queueBonusRound, true);
});
