import type { BattleMode, BattleSessionState, ExplanationMode } from '../types';
import {
  applyPlayerStrike,
  attemptByteBallCapture,
  calculateCaptureChance,
  validateCodeStrike,
} from '../game/battleLogic';
import {
  buildCodeBricks,
  buildGuidedStarter,
  buildMemoryWhiteboard,
  buildMentorWalkthrough,
  buildRagXRayHtml,
  buildSqlXRayHtml,
  evaluateBrickOrder,
  getAnalogyCard,
  getCoachHint,
  getLanguageEquivalents,
  getPaycheckTag,
  highlightJargonHtml,
  lookupJargon,
  type CodeBrick,
  type CoachHintResult,
  type TranslatorLang,
} from '../data/learningScaffold';
import { createAcademyDatabase } from '../utils/sqlEngine';
import { escapeHtml, renderByteMonPortrait, renderDiagramBackdrop } from './svgDiagrams';

type ArenaStep = 'analogy' | 'label' | 'bricks' | 'code' | 'debug';

export interface BattleCallbacks {
  getExplanationMode: () => ExplanationMode;
  setExplanationMode: (mode: ExplanationMode) => void;
  getByteBalls: () => number;
  spendByteBall: () => boolean;
  onAudio: (kind: 'click' | 'hit' | 'crit' | 'miss' | 'capture' | 'victory' | 'wobble' | 'punch' | 'slam' | 'parry' | 'whoosh') => void;
  onMiss?: (byteMonId: string, byteMonName: string, biome: BattleSessionState['byteMon']['biome'], mode: BattleMode) => void;
  onStateChange: (state: BattleSessionState) => void;
  onFinish: (state: BattleSessionState, outcome: 'captured' | 'won' | 'lost' | 'fled') => void;
}

export class BattleArenaUI {
  private overlay: HTMLElement;
  private state: BattleSessionState | null = null;
  private cb: BattleCallbacks;
  private step: ArenaStep = 'analogy';
  private selectedChip: string | null = null;
  private labelPlacements: Record<string, string> = {};
  private brickPool: CodeBrick[] = [];
  private brickCorrectIds: string[] = [];
  private placedBrickIds: string[] = [];
  private bricksSolved = false;
  private activeBrickTip = 'Click any code brick to see what it does in 5 words.';
  private codeDraft = '';
  private codeBlankHint = '';
  private codeDiffHtml = '';
  private xrayHtml = '';
  private coachHint: CoachHintResult | null = null;
  private bonusRoundPending = false;
  private jargonPopup: { term: string; definition: string; example: string } | null = null;
  private translatorLang: TranslatorLang = 'python';
  private mentorNote = '';
  private battleShake = false;
  private hitFlash = false;
  private parryGlow = false;
  private seqActive = false;
  private physBusy = false;
  private comboCharge = 0;
  private floatingDmg: { text: string; isCrit: boolean; isPlayer: boolean } | null = null;
  private floatTimer: number | null = null;

  constructor(root: HTMLElement, cb: BattleCallbacks) {
    this.cb = cb;
    this.overlay = document.createElement('div');
    this.overlay.className = 'modal-backdrop hidden';
    this.overlay.id = 'battle-modal';
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-modal', 'true');
    this.overlay.setAttribute('aria-label', 'ByteMon Battle Arena');
    root.appendChild(this.overlay);
  }

  public isOpen(): boolean {
    return this.state !== null;
  }

  public open(initial: BattleSessionState, initialMode?: BattleMode): void {
    this.state = initialMode ? { ...initial, activeMode: initialMode } : initial;
    const isPro = this.cb.getExplanationMode() === 'pro';
    // Beginner mode opens with the 15-second Visual Analogy Card before Stage 1!
    this.step = initialMode ? initialMode : isPro ? 'label' : 'analogy';

    const built = buildCodeBricks(initial.byteMon.codeChallenge);
    this.brickPool = built.bricks;
    this.brickCorrectIds = built.correctIds;
    this.placedBrickIds = [];
    this.bricksSolved = false;
    this.activeBrickTip = 'Click any code brick to see what it does in 5 words.';

    this.selectedChip = null;
    this.labelPlacements = {};
    this.loadCodeDraftForMode(initial, isPro);
    this.codeDiffHtml = '';
    this.xrayHtml = initial.byteMon.biome === 'ai' ? buildRagXRayHtml(1) : '';
    this.coachHint = null;
    this.bonusRoundPending = false;
    this.jargonPopup = null;
    this.mentorNote = '';
    this.parryGlow = false;
    this.seqActive = false;
    this.physBusy = false;
    this.comboCharge = 0;
    this.floatingDmg = null;

    this.overlay.classList.remove('hidden');
    document.body.dataset.state = 'battle';
    this.render();
  }

  private loadCodeDraftForMode(state: BattleSessionState, isPro: boolean): void {
    const ch = state.byteMon.codeChallenge;
    const isBoss = state.byteMon.rarity === 'gym' || state.byteMon.rarity === 'boss';
    if (isPro || isBoss) {
      this.codeDraft = ch.starterCode;
      this.codeBlankHint = isBoss && !isPro
        ? 'Boss Battle: Complete the query below (or ask Professor Byte for a Spotlight hint!).'
        : 'Pro Mode: Full editor unlocked — write or refine your production solution.';
    } else {
      const guided = buildGuidedStarter(ch);
      this.codeDraft = guided.guidedCode;
      this.codeBlankHint = guided.blankLabel;
    }
  }

  public close(): void {
    this.state = null;
    this.jargonPopup = null;
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
    if (document.body.dataset.state === 'battle') {
      document.body.dataset.state = 'playing';
    }
  }

  public rerenderIfOpen(): void {
    if (!this.state) return;
    this.loadCodeDraftForMode(this.state, this.cb.getExplanationMode() === 'pro');
    this.render();
  }

  private renderMemoryWhiteboardHtml(s: BattleSessionState): string {
    const steps = buildMemoryWhiteboard(s.byteMon, this.codeDraft);
    return `
      <div class="xray-panel">
        <div class="xray-head"><strong>Live Memory Whiteboard</strong><span class="xray-pill where">Step-by-Step Trace</span></div>
        <div class="mem-steps">
          ${steps
            .map(
              (st) => `
            <div class="mem-step">
              <div class="mem-step-label"><strong>#${st.step}</strong> ${escapeHtml(st.label)}</div>
              <div class="mem-vars">
                ${st.vars
                  .map(
                    (v) => `<span class="mem-var ${v.changed ? 'changed' : ''}"><code>${escapeHtml(v.name)}</code> = ${escapeHtml(v.value)}</span>`,
                  )
                  .join('')}
              </div>
            </div>`,
            )
            .join('')}
        </div>
      </div>
    `;
  }

  private render(): void {
    if (!this.state) return;
    const s = this.state;
    const bm = s.byteMon;
    const explMode = this.cb.getExplanationMode();
    const enemyPct = Math.round((s.enemyHp / Math.max(1, s.enemyMaxHp)) * 100);
    const playerPct = Math.round((s.playerHp / Math.max(1, s.playerMaxHp)) * 100);
    const catchPct = Math.round(calculateCaptureChance(s.enemyHp, s.enemyMaxHp, bm.rarity) * 100);
    const balls = this.cb.getByteBalls();
    const paycheckTag = getPaycheckTag(bm);

    const tabs: Array<{ id: ArenaStep; label: string; tag: string; done?: boolean }> = [
      { id: 'analogy', label: '0. Analogy', tag: '15s Intro', done: this.step !== 'analogy' },
      { id: 'label', label: '1. Label', tag: 'Tap / Drag', done: s.solvedModes.includes('label') },
      { id: 'bricks', label: '2. Blocks', tag: 'Code Bricks', done: this.bricksSolved },
      { id: 'code', label: '3. Code', tag: explMode === 'pro' ? 'Full Editor' : 'Guided 90%', done: s.solvedModes.includes('code') },
      { id: 'debug', label: '4. Debug', tag: bm.debugChallenge.severity, done: s.solvedModes.includes('debug') },
    ];

    this.overlay.innerHTML = `
      <div class="battle-card ${this.battleShake ? 'shake' : ''} ${this.hitFlash ? 'hit-flash' : ''} ${this.parryGlow ? 'parry-glow' : ''} ${this.seqActive ? 'seq-active' : ''}" style="--bm-accent:${escapeHtml(bm.primaryColor)}">
        ${this.floatingDmg ? `<div class="float-dmg ${this.floatingDmg.isCrit ? 'crit' : ''} ${this.floatingDmg.isPlayer ? 'player' : ''}">${escapeHtml(this.floatingDmg.text)}</div>` : ''}
        ${
          this.jargonPopup
            ? `<div class="jargon-popover" role="status">
                <div class="jargon-pop-head">
                  <strong>📖 ${escapeHtml(this.jargonPopup.term)}</strong>
                  <button type="button" class="jargon-close" data-act="close-jargon" aria-label="Close definition">×</button>
                </div>
                <p>${escapeHtml(this.jargonPopup.definition)}</p>
                <code>Example: ${escapeHtml(this.jargonPopup.example)}</code>
              </div>`
            : ''
        }

        <div class="battle-header">
          <div class="battle-enemy-head">
            ${renderByteMonPortrait(bm, 74)}
            <div>
              <div class="battle-meta-row">
                <span class="bm-badge rarity-${bm.rarity}">${bm.rarity.toUpperCase()}</span>
                <span class="bm-track">${escapeHtml(bm.track)}</span>
                ${s.combo > 1 ? `<span class="combo-tag">${s.combo}× COMBO</span>` : ''}
              </div>
              <h2 class="battle-title">${escapeHtml(bm.name)} <span class="muted">· ${escapeHtml(bm.title)}</span></h2>
              <div class="hp-row">
                <span class="hp-label">HP ${s.enemyHp}/${s.enemyMaxHp}</span>
                <div class="hp-track"><div class="hp-fill enemy" style="width:${enemyPct}%"></div></div>
              </div>
              <div class="paycheck-tag">💰 ${escapeHtml(paycheckTag)}</div>
            </div>
          </div>
          <div class="battle-top-actions">
            <div class="player-hp-box">
              <span class="hp-label">FOCUS ${s.playerHp}/${s.playerMaxHp}</span>
              <div class="hp-track"><div class="hp-fill player" style="width:${playerPct}%"></div></div>
            </div>
            <div class="battle-util-row">
              <button type="button" class="chip-btn ${explMode === 'eli5' ? 'active' : ''}" data-act="mode-eli5" title="Beginner Friendly Mode (Blocks & Analogies)">Beginner ELI5</button>
              <button type="button" class="chip-btn ${explMode === 'pro' ? 'active' : ''}" data-act="mode-pro" title="Pro Engineer Mode (Full Code & Depth)">Pro Mode</button>
              <button type="button" class="btn-ghost" data-act="flee" aria-label="Run from battle">Run</button>
            </div>
          </div>
        </div>

        <div class="battle-log-bar ${s.lastResult}">
          <strong>${highlightJargonHtml(s.log)}</strong>
          <p class="expl-line">
            <span class="expl-pill">${explMode === 'eli5' ? 'ELI5' : 'PRO'}</span>
            ${highlightJargonHtml(explMode === 'eli5' ? s.lastExplanationEli5 : s.lastExplanationPro)}
          </p>
        </div>

        ${
          s.status === 'active'
            ? `
          <div class="battle-tabs ladder-tabs" role="tablist" aria-label="4-Step Learning Ladder">
            ${tabs
              .map(
                (t) => `
              <button type="button" role="tab" aria-selected="${this.step === t.id}" class="tab-btn ${this.step === t.id ? 'active' : ''}" data-step="${t.id}">
                <span>${t.label}</span>
                <small>${t.done ? '✓ DONE' : t.tag}</small>
              </button>`,
              )
              .join('')}
            <button type="button" class="ball-btn" data-act="throw-ball" ${balls <= 0 ? 'disabled' : ''}>
              ByteBall · ${catchPct}% <small>(${balls} left)</small>
            </button>
          </div>
          ${
            this.bonusRoundPending
              ? `<div class="bonus-banner">🎯 <strong>Bonus Confidence Round Active!</strong> Professor Byte showed you the pattern — now run it yourself to lock in the win!</div>`
              : ''
          }
          <div class="battle-action-bar" role="group" aria-label="Physical Fight Actions">
            <button type="button" class="phys-btn" data-act="phys-strike" ${this.physBusy ? 'disabled' : ''}>
              <span>👊 Quick Strike</span>
              <small>-12 HP · +1 Charge</small>
            </button>
            <button type="button" class="phys-btn" data-act="phys-kick" ${this.physBusy ? 'disabled' : ''}>
              <span>🦶 Power Kick</span>
              <small>-20 HP · Heavy Hit</small>
            </button>
            <button type="button" class="phys-btn parry" data-act="phys-parry" ${this.physBusy ? 'disabled' : ''}>
              <span>🛡️ Block / Parry</span>
              <small>+18 Focus · Shield</small>
            </button>
            <button type="button" class="phys-btn seq" data-act="phys-seq" ${this.physBusy ? 'disabled' : ''}>
              <span>⚡ Action Sequence</span>
              <small>3-Hit Combo (${Math.min(3, this.comboCharge)}/3)</small>
            </button>
          </div>
          <div class="battle-stage">${this.renderStage(s)}</div>
          ${this.step !== 'analogy' ? this.renderCoachBar() : ''}
        `
            : `
          <div class="battle-outcome">
            <h3>${
              s.status === 'captured'
                ? `${escapeHtml(bm.name)} Captured!`
                : s.status === 'won'
                  ? `${escapeHtml(bm.name)} Defeated!`
                  : 'Focus Depleted'
            }</h3>
            <p class="muted">${highlightJargonHtml(bm.cheatSheet.careerValue)}</p>
            <div class="outcome-actions">
              ${
                s.status === 'won'
                  ? `<button type="button" class="btn-primary" data-act="finish-capture">Add to ByteDex (+${bm.xpReward} XP)</button>`
                  : s.status === 'captured'
                    ? `<button type="button" class="btn-primary" data-act="finish-capture">Continue Quest (+${bm.xpReward} XP)</button>`
                    : `<button type="button" class="btn-primary" data-act="retry">Retry Battle</button>`
              }
            </div>
          </div>
        `
        }
      </div>
    `;

    this.bindEvents();
  }

  private renderCoachBar(): string {
    return `
      <div class="coach-bar">
        <div class="coach-head">
          <span class="coach-avatar">🤖 Professor Byte</span>
          <div class="coach-btns">
            <button type="button" class="btn-ghost sm" data-act="coach-1">Hint 1 · Nudge</button>
            <button type="button" class="btn-ghost sm" data-act="coach-2">Hint 2 · Spotlight</button>
            <button type="button" class="btn-ghost sm" data-act="coach-3">Hint 3 · Walkthrough</button>
          </div>
        </div>
        ${
          this.coachHint
            ? `<div class="coach-msg tier-${this.coachHint.tier}"><strong>${escapeHtml(this.coachHint.title)}:</strong> ${highlightJargonHtml(this.coachHint.message)}</div>`
            : `<p class="muted" style="font-size:11px;margin:4px 0 0">Stuck? Zero penalties for asking! Tap underlined technical words anytime for plain-English definitions.</p>`
        }
      </div>
    `;
  }

  private renderStage(s: BattleSessionState): string {
    const bm = s.byteMon;

    if (this.step === 'analogy') {
      const card = getAnalogyCard(bm);
      const eq = getLanguageEquivalents(bm.biome);
      return `
        <div class="analogy-card">
          <div class="analogy-visual">
            <span class="analogy-emoji" aria-hidden="true">${card.objectEmoji}</span>
            <span class="analogy-label">${escapeHtml(card.objectLabel)}</span>
          </div>
          <div class="analogy-body">
            <span class="quest-kicker">10-Second Visual Analogy · Zero Jargon</span>
            <h3>${escapeHtml(card.headline)}</h3>
            <ul class="analogy-steps">
              ${card.steps.slice(0, 2).map((st) => `<li>${highlightJargonHtml(st)}</li>`).join('')}
            </ul>
            <div class="lang-translator">
              <div class="lang-tab-row">
                <span class="muted" style="font-size:11px"><strong>Same Logic, Any Language:</strong> ${escapeHtml(eq.conceptLabel)}</span>
                <div class="lang-tab-group">
                  ${(['python', 'javascript', 'java'] as const)
                    .map(
                      (lang) =>
                        `<button type="button" class="chip-btn ${this.translatorLang === lang ? 'active' : ''}" data-translator-lang="${lang}" style="padding:2px 8px;font-size:10px">${lang === 'javascript' ? 'JS' : lang.toUpperCase()}</button>`,
                    )
                    .join('')}
                </div>
              </div>
              <pre class="mini-code" style="margin:0">${escapeHtml(eq.snippets[this.translatorLang])}</pre>
            </div>
            <div class="analogy-cta-row">
              <button type="button" class="btn-primary" data-act="start-stage-1">Got It — Launch Stage 1 (Zero Typing) →</button>
              <button type="button" class="btn-ghost" data-act="watch-mentor">Watch Mentor Solve 1</button>
              <button type="button" class="btn-ghost" data-act="jump-pro-code">Skip to Real Code</button>
            </div>
            ${this.mentorNote ? `<div class="mentor-box"><strong>Mentor Walkthrough:</strong> ${escapeHtml(this.mentorNote)}</div>` : ''}
          </div>
        </div>
      `;
    }

    if (this.step === 'label') {
      const ch = bm.labelChallenge;
      const usedTerms = new Set(Object.values(this.labelPlacements));
      return `
        <div class="label-arena">
          <div class="stage-head">
            <div>
              <h3>Stage 1 · ${escapeHtml(ch.title)}</h3>
              <p class="muted">${highlightJargonHtml(ch.subtitle)}</p>
            </div>
            <div class="stage-btns">
              <button type="button" class="btn-ghost" data-act="clear-labels">Clear</button>
              <button type="button" class="btn-primary" data-act="submit-labels">Verify &amp; Strike</button>
            </div>
          </div>
          <div class="diagram-wrap">
            ${renderDiagramBackdrop(ch)}
            <div class="diagram-slots">
              ${ch.slots
                .map((slot) => {
                  const placed = this.labelPlacements[slot.id] ?? '';
                  const isPipe = ch.diagramType === 'rag' || ch.diagramType === 'sql-order' || ch.diagramType === 'http';
                  const slotY = isPipe ? 66 : slot.y;
                  return `
                    <button type="button" class="slot-btn ${placed ? 'filled' : ''} ${this.selectedChip ? 'ready' : ''}" data-slot="${slot.id}" style="left:${slot.x}%;top:${slotY}%">
                      <span class="slot-prompt">${escapeHtml(slot.prompt)}</span>
                      <strong>${placed ? escapeHtml(placed) : 'Tap to place'}</strong>
                    </button>`;
                })
                .join('')}
            </div>
          </div>
          <div class="chip-bank">
            ${ch.bank
              .map((term) => {
                const isSelected = this.selectedChip === term;
                const isUsed = usedTerms.has(term);
                return `<button type="button" draggable="true" class="bank-chip ${isSelected ? 'selected' : ''} ${isUsed ? 'used' : ''}" data-chip="${escapeHtml(term)}">${escapeHtml(term)}</button>`;
              })
              .join('')}
          </div>
        </div>
      `;
    }

    if (this.step === 'bricks') {
      const placedSet = new Set(this.placedBrickIds);
      const placedBricks = this.placedBrickIds
        .map((id) => this.brickPool.find((b) => b.id === id))
        .filter((b): b is CodeBrick => Boolean(b));
      const remaining = this.brickPool.filter((b) => !placedSet.has(b.id));

      return `
        <div class="bricks-arena">
          <div class="stage-head">
            <div>
              <h3>Stage 2 · Code-Block Builder (Parsons Problem)</h3>
              <p class="muted">Click color-coded bricks in the right order to build real ${bm.codeChallenge.language.toUpperCase()} — zero typing needed!</p>
            </div>
            <div class="stage-btns">
              <button type="button" class="btn-ghost" data-act="clear-bricks">Reset Blocks</button>
              <button type="button" class="btn-primary" data-act="check-bricks">Run Blocks &amp; Strike</button>
            </div>
          </div>
          <div class="brick-tip-bar">💡 ${escapeHtml(this.activeBrickTip)}</div>
          <div class="brick-tray-label">Your Assembled Code (click a brick to remove it):</div>
          <div class="brick-drop-tray">
            ${
              placedBricks.length === 0
                ? `<span class="muted" style="font-size:12px">Tap bricks from the bank below to snap them here in order…</span>`
                : placedBricks
                    .map(
                      (b, idx) =>
                        `<button type="button" class="code-brick kind-${b.kind} placed" data-remove-brick="${b.id}" title="${escapeHtml(b.tooltip)}"><span class="brick-idx">${idx + 1}</span> <code>${escapeHtml(b.text)}</code></button>`,
                    )
                    .join('')
            }
          </div>
          <div class="brick-tray-label">Available Bricks (avoid trap decoys!):</div>
          <div class="brick-bank">
            ${remaining
              .map(
                (b) =>
                  `<button type="button" class="code-brick kind-${b.kind}" data-add-brick="${b.id}" title="${escapeHtml(b.tooltip)}"><code>${escapeHtml(b.text)}</code></button>`,
              )
              .join('')}
          </div>
        </div>
      `;
    }

    if (this.step === 'code') {
      const ch = bm.codeChallenge;
      const sideXRay =
        ch.language === 'sql'
          ? this.xrayHtml || '<div class="xray-panel muted">Run your SQL query to light up the Live X-Ray (JOIN glow, WHERE dim, GROUP BY buckets).</div>'
          : bm.biome === 'ai'
            ? this.xrayHtml || buildRagXRayHtml(1)
            : this.renderMemoryWhiteboardHtml(s);

      return `
        <div class="code-arena">
          <div class="stage-head">
            <div>
              <h3>Stage 3 · ${escapeHtml(ch.title)} <span class="lang-tag">${ch.language.toUpperCase()}</span></h3>
              <p class="muted">${highlightJargonHtml(ch.prompt)}</p>
            </div>
            <div class="stage-btns">
              <button type="button" class="btn-ghost" data-act="watch-mentor">Watch Mentor Solve 1</button>
              <button type="button" class="btn-ghost" data-act="fill-guided">Reset Blank</button>
              <button type="button" class="btn-primary" data-act="run-code">Run &amp; Strike</button>
            </div>
          </div>
          <div class="schema-strip"><strong>${this.cb.getExplanationMode() === 'pro' ? 'Pro Mode' : 'Guided 90% Starter'}:</strong> ${escapeHtml(this.codeBlankHint)}</div>
          ${this.mentorNote ? `<div class="mentor-box" style="margin-bottom:8px"><strong>Mentor Walkthrough:</strong> ${escapeHtml(this.mentorNote)}</div>` : ''}
          <div class="code-xray-grid">
            <div>
              <textarea id="battle-code-input" class="code-editor" spellcheck="false" aria-label="Code Strike editor">${escapeHtml(this.codeDraft)}</textarea>
              ${this.codeDiffHtml ? `<div class="diff-box">${this.codeDiffHtml}</div>` : ''}
            </div>
            <div class="xray-col">${sideXRay}</div>
          </div>
        </div>
      `;
    }

    // Debug Boss Fix mode
    const dbg = bm.debugChallenge;
    return `
      <div class="debug-arena">
        <div class="stage-head">
          <div>
            <h3><span class="sev-badge">${dbg.severity}</span> ${escapeHtml(dbg.title)}</h3>
            <p class="muted">${highlightJargonHtml(dbg.symptom)}</p>
          </div>
        </div>
        <pre class="log-snippet">${escapeHtml(dbg.logSnippet)}</pre>
        <p class="debug-question">${highlightJargonHtml(dbg.question)}</p>
        <div class="debug-options">
          ${dbg.options
            .map(
              (opt) => `
            <button type="button" class="debug-opt-btn" data-debug="${opt.id}">
              <strong>${escapeHtml(opt.label)}</strong>
              <span>${highlightJargonHtml(opt.detail)}</span>
            </button>`,
            )
            .join('')}
        </div>
      </div>
    `;
  }

  private triggerShake(dmgText?: string, isCrit = false, isPlayer = false): void {
    this.battleShake = true;
    this.hitFlash = !isPlayer;
    if (dmgText) {
      this.floatingDmg = { text: dmgText, isCrit, isPlayer };
      if (this.floatTimer !== null) window.clearTimeout(this.floatTimer);
      this.floatTimer = window.setTimeout(() => {
        this.floatingDmg = null;
        this.overlay.querySelector('.float-dmg')?.remove();
      }, 900);
    }
    window.setTimeout(() => {
      this.battleShake = false;
      this.hitFlash = false;
      const card = this.overlay.querySelector('.battle-card');
      card?.classList.remove('shake', 'hit-flash');
    }, 340);
  }

  private bindEvents(): void {
    const codeInput = this.overlay.querySelector('#battle-code-input') as HTMLTextAreaElement | null;
    if (codeInput) {
      codeInput.addEventListener('input', () => {
        this.codeDraft = codeInput.value;
      });
    }

    // Same Logic, Any Language translator tabs
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-translator-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.translatorLang = btn.dataset.translatorLang as TranslatorLang;
        this.cb.onAudio('click');
        this.render();
      });
    });

    // Jargon Buster popovers
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-jargon]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const entry = lookupJargon(btn.dataset.jargon ?? '');
        if (!entry) return;
        this.cb.onAudio('click');
        this.jargonPopup = entry;
        this.render();
      });
    });

    // Ladder step tabs
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.state) return;
        this.cb.onAudio('click');
        const nextStep = btn.dataset.step as ArenaStep;
        this.step = nextStep;
        this.coachHint = null;
        if (nextStep === 'label' || nextStep === 'code' || nextStep === 'debug') {
          this.state = { ...this.state, activeMode: nextStep };
        }
        this.render();
      });
    });

    // Label Match chips & slots
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onAudio('click');
        const term = btn.dataset.chip ?? '';
        this.selectedChip = this.selectedChip === term ? null : term;
        this.render();
      });
      btn.addEventListener('dragstart', (e) => {
        e.dataTransfer?.setData('text/plain', btn.dataset.chip ?? '');
      });
    });

    this.overlay.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotId = btn.dataset.slot ?? '';
        if (this.selectedChip) {
          this.labelPlacements[slotId] = this.selectedChip;
          this.selectedChip = null;
        } else if (this.labelPlacements[slotId]) {
          delete this.labelPlacements[slotId];
        }
        this.cb.onAudio('click');
        this.render();
      });
      btn.addEventListener('dragover', (e) => {
        e.preventDefault();
        btn.classList.add('ready');
      });
      btn.addEventListener('dragleave', () => {
        if (!this.selectedChip) btn.classList.remove('ready');
      });
      btn.addEventListener('drop', (e) => {
        e.preventDefault();
        const term = e.dataTransfer?.getData('text/plain');
        const slotId = btn.dataset.slot ?? '';
        if (term && slotId) {
          this.labelPlacements[slotId] = term;
          this.selectedChip = null;
          this.cb.onAudio('click');
          this.render();
        }
      });
    });

    // Code-Block Builder bricks
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-add-brick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.addBrick ?? '';
        const brick = this.brickPool.find((b) => b.id === id);
        if (!brick) return;
        this.cb.onAudio('click');
        this.activeBrickTip = `${brick.text.slice(0, 28)} → ${brick.tooltip}`;
        this.placedBrickIds.push(id);
        this.render();
      });
    });
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-remove-brick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.removeBrick ?? '';
        this.cb.onAudio('click');
        this.placedBrickIds = this.placedBrickIds.filter((x) => x !== id);
        this.render();
      });
    });

    // Debug Boss Fix options
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-debug]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.state) return;
        const opt = this.state.byteMon.debugChallenge.options.find((o) => o.id === btn.dataset.debug);
        if (!opt) return;
        const prevEnemy = this.state.enemyHp;
        const prevPlayer = this.state.playerHp;
        this.state = applyPlayerStrike(
          this.state,
          'debug',
          opt.correct,
          opt.correct,
          opt.correct
            ? `CRITICAL FIX! Root cause neutralized — ${opt.detail}`
            : `Close! Professor Byte suggests checking: ${opt.detail}`,
          this.state.byteMon.debugChallenge.eli5,
          this.state.byteMon.debugChallenge.pro,
        );
        this.cb.onAudio(opt.correct ? 'crit' : 'miss');
        if (opt.correct) {
          this.bonusRoundPending = false;
          this.triggerShake(`-${prevEnemy - this.state.enemyHp} CRIT!`, true, false);
        } else {
          this.triggerShake(`-${prevPlayer - this.state.playerHp}`, false, true);
          this.cb.onMiss?.(this.state.byteMon.id, this.state.byteMon.name, this.state.byteMon.biome, 'debug');
        }
        this.cb.onStateChange(this.state);
        if (this.state.status === 'won') this.cb.onAudio('victory');
        this.render();
      });
    });

    // Action buttons
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.state) return;
        const act = btn.dataset.act;
        if (act === 'close-jargon') {
          this.jargonPopup = null;
          this.render();
        } else if (act === 'mode-eli5') {
          this.cb.setExplanationMode('eli5');
          this.loadCodeDraftForMode(this.state, false);
          this.render();
        } else if (act === 'mode-pro') {
          this.cb.setExplanationMode('pro');
          this.loadCodeDraftForMode(this.state, true);
          if (this.step === 'analogy') this.step = 'code';
          this.render();
        } else if (act === 'start-stage-1') {
          this.cb.onAudio('click');
          this.step = 'label';
          this.render();
        } else if (act === 'jump-pro-code') {
          this.cb.onAudio('click');
          this.step = 'code';
          this.render();
        } else if (act === 'flee') {
          const st = this.state;
          this.close();
          this.cb.onFinish(st, 'fled');
        } else if (act === 'clear-labels') {
          this.labelPlacements = {};
          this.selectedChip = null;
          this.render();
        } else if (act === 'submit-labels') {
          const ch = this.state.byteMon.labelChallenge;
          const allCorrect = ch.slots.every((sl) => this.labelPlacements[sl.id] === sl.answer);
          const correctCount = ch.slots.filter((sl) => this.labelPlacements[sl.id] === sl.answer).length;
          const prevEnemy = this.state.enemyHp;
          const prevPlayer = this.state.playerHp;
          this.state = applyPlayerStrike(
            this.state,
            'label',
            allCorrect,
            false,
            allCorrect
              ? `Stage 1 Cleared (${correctCount}/${ch.slots.length})! Now try Stage 2 Code Bricks!`
              : `Matched ${correctCount}/${ch.slots.length}. Tap Hint 1 or 2 below if you want Professor Byte’s nudge!`,
            ch.eli5,
            ch.pro,
          );
          this.cb.onAudio(allCorrect ? 'hit' : 'miss');
          if (allCorrect) {
            this.triggerShake(`-${prevEnemy - this.state.enemyHp}`, false, false);
            if (this.state.status === 'active') this.step = 'bricks';
          } else {
            this.triggerShake(`-${prevPlayer - this.state.playerHp}`, false, true);
            this.coachHint = getCoachHint(2, this.state.byteMon, 'label');
            this.cb.onMiss?.(this.state.byteMon.id, this.state.byteMon.name, this.state.byteMon.biome, 'label');
          }
          this.cb.onStateChange(this.state);
          if (this.state.status === 'won') this.cb.onAudio('victory');
          this.render();
        } else if (act === 'clear-bricks') {
          this.placedBrickIds = [];
          this.render();
        } else if (act === 'check-bricks') {
          const evalRes = evaluateBrickOrder(this.brickCorrectIds, this.placedBrickIds);
          const prevEnemy = this.state.enemyHp;
          const prevPlayer = this.state.playerHp;
          this.state = applyPlayerStrike(
            this.state,
            'code',
            evalRes.passed,
            false,
            evalRes.passed
              ? `Stage 2 Blocks Cleared (${evalRes.matchedCount}/${evalRes.total})! Ready for Stage 3 Guided Code!`
              : `Nice try (${evalRes.matchedCount}/${evalRes.total} in place). Check block #${Math.max(1, evalRes.firstWrongIndex + 1)}!`,
            this.state.byteMon.codeChallenge.eli5,
            this.state.byteMon.codeChallenge.pro,
          );
          this.cb.onAudio(evalRes.passed ? 'hit' : 'miss');
          if (evalRes.passed) {
            this.bricksSolved = true;
            this.bonusRoundPending = false;
            this.triggerShake(`-${prevEnemy - this.state.enemyHp}`, false, false);
            if (this.state.status === 'active') this.step = 'code';
          } else {
            this.triggerShake(`-${prevPlayer - this.state.playerHp}`, false, true);
            this.coachHint = getCoachHint(2, this.state.byteMon, 'bricks');
          }
          this.cb.onStateChange(this.state);
          if (this.state.status === 'won') this.cb.onAudio('victory');
          this.render();
        } else if (act === 'fill-guided') {
          this.loadCodeDraftForMode(this.state, this.cb.getExplanationMode() === 'pro');
          this.render();
        } else if (act === 'coach-1' || act === 'coach-2' || act === 'coach-3') {
          const tier = act === 'coach-1' ? 1 : act === 'coach-2' ? 2 : 3;
          const modeKey = this.step === 'bricks' ? 'bricks' : this.step === 'analogy' ? 'label' : this.step;
          this.coachHint = getCoachHint(tier, this.state.byteMon, modeKey, this.codeDraft);
          this.cb.onAudio('click');
          if (tier === 3) {
            this.bonusRoundPending = true;
            if (this.step === 'label') {
              for (const sl of this.state.byteMon.labelChallenge.slots) {
                this.labelPlacements[sl.id] = sl.answer;
              }
            } else if (this.step === 'bricks') {
              this.placedBrickIds = [...this.brickCorrectIds];
            } else if (this.step === 'code') {
              this.codeDraft = this.state.byteMon.codeChallenge.sampleSolution;
              if (this.state.byteMon.biome === 'ai') this.xrayHtml = buildRagXRayHtml(3);
            }
          }
          this.render();
        } else if (act === 'run-code') {
          const ch = this.state.byteMon.codeChallenge;
          const res = validateCodeStrike(ch, this.codeDraft, createAcademyDatabase());
          this.codeDiffHtml = res.diffLines
            .map((line) => `<div class="${line.startsWith('✓') ? 'diff-ok' : 'diff-err'}">${escapeHtml(line)}</div>`)
            .join('');
          if (ch.language === 'sql') {
            this.xrayHtml = buildSqlXRayHtml(this.codeDraft, res.sqlResult);
          } else if (this.state.byteMon.biome === 'ai') {
            this.xrayHtml = buildRagXRayHtml(res.passed ? 3 : 1);
          }
          const prevEnemy = this.state.enemyHp;
          const prevPlayer = this.state.playerHp;
          this.state = applyPlayerStrike(
            this.state,
            'code',
            res.passed,
            res.passed && ch.language === 'sql',
            res.summary,
            ch.eli5,
            ch.pro,
          );
          this.cb.onAudio(res.passed ? 'crit' : 'miss');
          if (res.passed) {
            this.bonusRoundPending = false;
            this.triggerShake(`-${prevEnemy - this.state.enemyHp}`, ch.language === 'sql', false);
          } else {
            this.triggerShake(`-${prevPlayer - this.state.playerHp}`, false, true);
            this.coachHint = getCoachHint(2, this.state.byteMon, 'code', this.codeDraft);
            this.cb.onMiss?.(this.state.byteMon.id, this.state.byteMon.name, this.state.byteMon.biome, 'code');
          }
          this.cb.onStateChange(this.state);
          if (this.state.status === 'won') this.cb.onAudio('victory');
          this.render();
        } else if (act === 'throw-ball') {
          if (!this.cb.spendByteBall()) return;
          this.cb.onAudio('wobble');
          const outcome = attemptByteBallCapture(this.state);
          this.state = outcome.nextState;
          this.cb.onAudio(outcome.caught ? 'capture' : 'miss');
          if (!outcome.caught) this.triggerShake('Broke Free!', false, true);
          else this.triggerShake('CAPTURED!', true, false);
          this.cb.onStateChange(this.state);
          this.render();
        } else if (act === 'finish-capture') {
          const st = this.state;
          this.close();
          this.cb.onFinish(st, st.status === 'captured' ? 'captured' : 'won');
        } else if (act === 'watch-mentor') {
          this.cb.onAudio('click');
          this.mentorNote = buildMentorWalkthrough(this.state.byteMon);
          this.render();
        } else if (act === 'phys-strike' && !this.physBusy) {
          this.runPhysicalMove('strike');
        } else if (act === 'phys-kick' && !this.physBusy) {
          this.runPhysicalMove('kick');
        } else if (act === 'phys-parry' && !this.physBusy) {
          this.runPhysicalMove('parry');
        } else if (act === 'phys-seq' && !this.physBusy) {
          this.runPhysicalMove('sequence');
        } else if (act === 'retry') {
          const bm = this.state.byteMon;
          this.state = {
            ...this.state,
            enemyHp: bm.maxHp,
            playerHp: this.state.playerMaxHp,
            status: 'active' as const,
            combo: 0,
            lastResult: 'none' as const,
            log: `Rematch started against ${bm.name}!`,
          };
          this.render();
        }
      });
    });
  }

  private runPhysicalMove(kind: 'strike' | 'kick' | 'parry' | 'sequence'): void {
    if (!this.state || this.state.status !== 'active') return;
    const bm = this.state.byteMon;

    if (kind === 'parry') {
      this.cb.onAudio('parry');
      const healed = Math.min(18, this.state.playerMaxHp - this.state.playerHp);
      this.state = {
        ...this.state,
        playerHp: Math.min(this.state.playerMaxHp, this.state.playerHp + 18),
        combo: this.state.combo + 1,
        lastResult: 'hit',
        log: healed > 0 ? `🛡️ Perfect Parry! Guard raised & +${healed} Focus restored!` : '🛡️ Iron Guard! Enemy attack deflected cleanly!',
      };
      this.comboCharge = Math.min(3, this.comboCharge + 1);
      this.parryGlow = true;
      this.render();
      window.setTimeout(() => {
        this.parryGlow = false;
        this.overlay.querySelector('.battle-card')?.classList.remove('parry-glow');
      }, 360);
      this.cb.onStateChange(this.state);
      return;
    }

    if (kind === 'strike' || kind === 'kick') {
      const dmg = kind === 'kick' ? 20 : 12;
      this.cb.onAudio(kind === 'kick' ? 'slam' : 'punch');
      const nextHp = Math.max(1, this.state.enemyHp - dmg);
      const actual = this.state.enemyHp - nextHp;
      this.comboCharge = Math.min(3, this.comboCharge + (kind === 'kick' ? 2 : 1));
      this.state = {
        ...this.state,
        enemyHp: nextHp,
        combo: this.state.combo + 1,
        lastResult: kind === 'kick' ? 'crit' : 'hit',
        log: kind === 'kick'
          ? `🦶 Power Kick landed! ${bm.name} staggered (-${actual} HP). Finish with Code or ByteBall!`
          : `👊 Quick Strike hit ${bm.name} (-${actual} HP)! Charge ${this.comboCharge}/3.`,
      };
      this.triggerShake(`-${actual}`, kind === 'kick', false);
      this.cb.onStateChange(this.state);
      this.render();
      return;
    }

    // Choreographed 3-Hit Action Sequence (Jab → Uppercut → Ground-Slam Finisher)
    this.physBusy = true;
    this.seqActive = true;
    const bonus = this.comboCharge >= 3 ? 12 : 0;
    this.comboCharge = 0;
    const steps: Array<{ delay: number; label: string; dmg: number; sfx: 'punch' | 'whoosh' | 'slam' }> = [
      { delay: 0, label: 'Hit 1/3 · Snap Jab!', dmg: 10, sfx: 'punch' },
      { delay: 220, label: 'Hit 2/3 · Rising Uppercut!', dmg: 14, sfx: 'whoosh' },
      { delay: 460, label: bonus > 0 ? 'FINISHER 3/3 · OVERDRIVE SLAM!' : 'Hit 3/3 · Shockwave Slam!', dmg: 18 + bonus, sfx: 'slam' },
    ];

    this.render();
    steps.forEach((step, idx) => {
      window.setTimeout(() => {
        if (!this.state || this.state.status !== 'active') {
          this.physBusy = false;
          this.seqActive = false;
          return;
        }
        this.cb.onAudio(step.sfx);
        const nextHp = Math.max(1, this.state.enemyHp - step.dmg);
        const actual = this.state.enemyHp - nextHp;
        const isLast = idx === steps.length - 1;
        this.state = {
          ...this.state,
          enemyHp: nextHp,
          combo: this.state.combo + 1,
          lastResult: isLast ? 'crit' : 'hit',
          log: isLast
            ? `⚡ ${step.label} (-${actual} HP) — ${bm.name} is weakened for capture or coding strike!`
            : `⚡ ${step.label} (-${actual} HP)`,
        };
        this.triggerShake(`-${actual}`, isLast, false);
        if (isLast) {
          this.physBusy = false;
          this.seqActive = false;
          this.cb.onStateChange(this.state);
        }
        this.render();
      }, step.delay);
    });
  }
}
