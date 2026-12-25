import { ALL_BYTEMON } from '../data/bytemonData';
import { BIOME_LIST, CAREER_ROADMAP, PORTFOLIO_CAPSTONES } from '../data/worldData';
import {
  ASSET_CONFIG,
  clearCustomAssetOverride,
  GLOBAL_NEGATIVE_PROMPT,
  GLOBAL_STYLE_SUFFIX,
  listCustomAssetOverrides,
  resolveBiomeEnvUrl,
  resolveCutsceneUrl,
  resolvePortraitUrl,
  setCustomAssetOverride,
} from '../config/assetConfig';
import { ASSET_PROMPT_PACK } from '../data/learningScaffold';
import { createAcademyDatabase, executeSql } from '../utils/sqlEngine';
import { exportSaveToJson, importSaveFromJson } from '../game/saveStore';
import type { BattleMode, BiomeId, ByteMonSpec, GameSaveState, SqlTable } from '../types';
import { escapeHtml, renderByteMonPortrait } from './svgDiagrams';
import { evaluateSalaryReadiness } from '../game/battleLogic';

export type ModalKind = 'none' | 'bytedex' | 'sql' | 'map' | 'roadmap' | 'cutscene' | 'dojo' | 'creator' | 'pause';

export interface ModalsCallbacks {
  getSave: () => GameSaveState;
  onWarp: (biome: BiomeId) => void;
  onBattle: (spec: ByteMonSpec, mode?: BattleMode) => void;
  onToggleDeliverable: (id: string) => void;
  onSaveNote: (byteMonId: string, note: string) => void;
  onClearWeakSkill: (key: string) => void;
  onImportSave: (state: GameSaveState) => void;
  onResetSave: () => void;
  onResume: () => void;
  onTitle: () => void;
  onClose: () => void;
  onAudio: (kind: 'click' | 'portal') => void;
}

export class AcademyModalsUI {
  private overlay: HTMLElement;
  private cb: ModalsCallbacks;
  private active: ModalKind = 'none';
  private dexSearch = '';
  private dexFilter: 'all' | BiomeId = 'all';
  private dexTab: 'library' | 'dojo' = 'library';
  private sqlDb: Record<string, SqlTable> = createAcademyDatabase();
  private sqlDraft = 'SELECT s.name, s.track, s.xp, d.dept_name\nFROM students s\nINNER JOIN departments d ON s.dept_id = d.id\nORDER BY s.xp DESC;';
  private sqlOutHtml = '';
  private cutsceneTimer: number | null = null;
  private cutsceneBossId = 'autoslop';
  private creatorTab: 'upload' | 'prompts' = 'upload';
  private lastCreatorStatus = '';

  constructor(root: HTMLElement, cb: ModalsCallbacks) {
    this.cb = cb;
    this.overlay = document.createElement('div');
    this.overlay.className = 'modal-backdrop hidden';
    this.overlay.id = 'academy-modal';
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-modal', 'true');
    root.appendChild(this.overlay);
  }

  public getActive(): ModalKind {
    return this.active;
  }

  public isOpen(): boolean {
    return this.active !== 'none';
  }

  public open(kind: ModalKind): void {
    this.clearCutsceneTimer();
    this.active = kind;
    if (kind === 'none') {
      this.close();
      return;
    }
    this.overlay.classList.remove('hidden');
    if (kind === 'pause') {
      document.body.dataset.state = 'paused';
    }
    this.render();
  }

  public close(): void {
    this.clearCutsceneTimer();
    this.active = 'none';
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
    if (document.body.dataset.state === 'paused') {
      document.body.dataset.state = 'playing';
    }
    this.cb.onClose();
  }

  private clearCutsceneTimer(): void {
    if (this.cutsceneTimer !== null) {
      window.clearInterval(this.cutsceneTimer);
      this.cutsceneTimer = null;
    }
  }

  private render(): void {
    const save = this.cb.getSave();
    if (this.active === 'bytedex') {
      this.renderByteDex(save);
    } else if (this.active === 'sql') {
      this.renderSqlLab();
    } else if (this.active === 'map') {
      this.renderFastTravelMap(save);
    } else if (this.active === 'roadmap') {
      this.renderRoadmap(save);
    } else if (this.active === 'cutscene') {
      this.renderCutscene();
    } else if (this.active === 'dojo') {
      this.renderDojo(save);
    } else if (this.active === 'creator') {
      this.renderCreatorStudio();
    } else if (this.active === 'pause') {
      this.renderPause(save);
    }
  }

  private renderByteDex(save: GameSaveState): void {
    const q = this.dexSearch.trim().toLowerCase();
    const filtered = ALL_BYTEMON.filter((b) => {
      if (this.dexFilter !== 'all' && b.biome !== this.dexFilter) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.track.toLowerCase().includes(q) ||
        b.cheatSheet.eli5.toLowerCase().includes(q) ||
        b.cheatSheet.snippet.toLowerCase().includes(q)
      );
    });

    const weakEntries = [...save.weakSkills].sort((a, b) => b.misses - a.misses);
    this.overlay.innerHTML = `
      <div class="panel-card wide">
        <div class="panel-head">
          <div>
            <h2>ByteDex &amp; Engineering Cheat-Sheet Library</h2>
            <p class="muted">${save.capturedIds.length}/${ALL_BYTEMON.length} ByteMon Captured · Review snippets, paycheck tags, interview cues &amp; weak-skill drills.</p>
          </div>
          <div class="stage-btns">
            <button type="button" class="chip-btn ${this.dexTab === 'library' ? 'active' : ''}" data-dex-tab="library">Cheat-Sheets</button>
            <button type="button" class="chip-btn ${this.dexTab === 'dojo' ? 'active' : ''}" data-dex-tab="dojo">Weak Skills (${weakEntries.length})</button>
            <button type="button" class="btn-ghost" data-close="1" aria-label="Close ByteDex">Close</button>
          </div>
        </div>
        ${
          this.dexTab === 'dojo'
            ? weakEntries.length === 0
              ? `<div class="empty-dojo"><strong>No weak skills logged yet!</strong><p class="muted">Miss any challenge during battle and it will appear here for 60-second spaced-repetition rematch drills.</p></div>`
              : `<div class="roadmap-list" style="margin-top:12px">
                  ${weakEntries
                    .map(
                      (e) => `
                    <div class="roadmap-row">
                      <div class="roadmap-foot">
                        <div>
                          <strong>${escapeHtml(e.byteMonName)}</strong>
                          <span class="lang-tag">${escapeHtml(e.mode.toUpperCase())}</span>
                          <span class="bm-badge" style="margin-left:6px">${escapeHtml(e.biome.toUpperCase())}</span>
                          <div class="muted" style="margin-top:4px">Missed ${e.misses}× · Drill this exact challenge mode to clear it.</div>
                        </div>
                        <div class="stage-btns">
                          <button type="button" class="btn-ghost sm" data-dojo-clear="${escapeHtml(e.key)}">Mark Mastered</button>
                          <button type="button" class="btn-primary sm" data-dojo-drill="${escapeHtml(e.byteMonId)}" data-dojo-mode="${e.mode}">60s Drill</button>
                        </div>
                      </div>
                    </div>`,
                    )
                    .join('')}
                </div>`
            : `
          <div class="dex-controls">
            <input type="search" id="dex-search" class="text-input" value="${escapeHtml(this.dexSearch)}" placeholder="Search SQL, JOIN, async, RAG, Java, CSS..." aria-label="Search ByteDex" />
            <div class="filter-row">
              ${(['all', 'sql', 'python', 'web', 'java', 'ai'] as const)
                .map(
                  (id) =>
                    `<button type="button" class="chip-btn ${this.dexFilter === id ? 'active' : ''}" data-dex-filter="${id}">${id.toUpperCase()}</button>`,
                )
                .join('')}
            </div>
          </div>
          <div class="dex-grid">
            ${filtered
              .map((bm) => {
                const caught = save.capturedIds.includes(bm.id);
                const defeated = save.defeatedIds.includes(bm.id);
                return `
                  <article class="dex-item ${caught ? 'caught' : ''}" style="--bm-accent:${escapeHtml(bm.primaryColor)}">
                    <div class="dex-item-head">
                      ${renderByteMonPortrait(bm, 54)}
                      <div>
                        <div class="dex-num">#${String(bm.number).padStart(2, '0')} · ${bm.biome.toUpperCase()}</div>
                        <h3>${escapeHtml(bm.name)}</h3>
                        <span class="bm-track">${caught ? '✓ CAPTURED' : defeated ? 'DEFEATED' : bm.rarity.toUpperCase()} · ${escapeHtml(bm.track)}</span>
                      </div>
                    </div>
                    <p class="dex-desc">${escapeHtml(save.explanationMode === 'eli5' ? bm.cheatSheet.eli5 : bm.cheatSheet.pro)}</p>
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px">
                      <span class="muted" style="font-size:10px;text-transform:uppercase;letter-spacing:0.06em">Production Snippet</span>
                      <button type="button" class="chip-btn" data-copy-snippet="${bm.id}" style="padding:2px 8px;font-size:10px">Copy</button>
                    </div>
                    <pre class="mini-code">${escapeHtml(bm.cheatSheet.snippet)}</pre>
                    <p class="muted" style="font-size:11px;margin:4px 0 6px"><strong>Interview cue:</strong> ${escapeHtml(bm.cheatSheet.pro.slice(0, 120))}${bm.cheatSheet.pro.length > 120 ? '…' : ''}</p>
                    <textarea class="dex-note-input" data-note-id="${bm.id}" rows="2" placeholder="Personal study note (auto-saved offline)…" aria-label="Study note for ${escapeHtml(bm.name)}">${escapeHtml(save.customNotes[bm.id] ?? '')}</textarea>
                    <div class="dex-foot">
                      <span class="salary-chip">${escapeHtml(bm.cheatSheet.careerValue.slice(0, 56))}…</span>
                      <button type="button" class="btn-primary sm" data-battle="${bm.id}">${caught ? 'Rematch' : 'Battle'}</button>
                    </div>
                  </article>`;
              })
              .join('')}
          </div>`
        }
      </div>
    `;
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-dex-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.dexTab = btn.dataset.dexTab as 'library' | 'dojo';
        this.cb.onAudio('click');
        this.renderByteDex(this.cb.getSave());
      });
    });
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-copy-snippet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const spec = ALL_BYTEMON.find((b) => b.id === btn.dataset.copySnippet);
        if (!spec) return;
        this.cb.onAudio('click');
        void navigator.clipboard?.writeText(spec.cheatSheet.snippet).then(() => {
          btn.textContent = 'Copied!';
          window.setTimeout(() => { btn.textContent = 'Copy'; }, 1400);
        }).catch(() => {
          btn.textContent = 'Ready';
        });
      });
    });
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-dojo-clear]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onAudio('click');
        this.cb.onClearWeakSkill(btn.dataset.dojoClear ?? '');
        this.renderByteDex(this.cb.getSave());
      });
    });
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-dojo-drill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const spec = ALL_BYTEMON.find((b) => b.id === btn.dataset.dojoDrill);
        const mode = btn.dataset.dojoMode as BattleMode;
        if (spec) {
          this.close();
          this.cb.onBattle(spec, mode);
        }
      });
    });
    const searchEl = this.overlay.querySelector('#dex-search') as HTMLInputElement | null;
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        this.dexSearch = searchEl.value;
        this.renderByteDex(this.cb.getSave());
        const refocused = this.overlay.querySelector('#dex-search') as HTMLInputElement | null;
        if (refocused) {
          refocused.focus();
          refocused.setSelectionRange(this.dexSearch.length, this.dexSearch.length);
        }
      });
    }
    this.overlay.querySelectorAll<HTMLTextAreaElement>('[data-note-id]').forEach((el) => {
      el.addEventListener('change', () => {
        this.cb.onSaveNote(el.dataset.noteId ?? '', el.value);
      });
      el.addEventListener('blur', () => {
        this.cb.onSaveNote(el.dataset.noteId ?? '', el.value);
      });
    });
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-dex-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.dexFilter = btn.dataset.dexFilter as 'all' | BiomeId;
        this.cb.onAudio('click');
        this.renderByteDex(this.cb.getSave());
      });
    });
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-battle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const spec = ALL_BYTEMON.find((b) => b.id === btn.dataset.battle);
        if (spec) {
          this.close();
          this.cb.onBattle(spec);
        }
      });
    });
    this.bindClose();
  }

  private renderSqlLab(): void {
    const presets: Array<{ label: string; sql: string }> = [
      { label: 'JOIN Departments', sql: 'SELECT s.name, s.track, s.xp, d.dept_name\nFROM students s\nINNER JOIN departments d ON s.dept_id = d.id\nORDER BY s.xp DESC;' },
      { label: 'GROUP BY Tracks', sql: 'SELECT track, COUNT(*) AS learners, AVG(xp) AS avg_xp\nFROM students\nGROUP BY track\nORDER BY avg_xp DESC;' },
      { label: 'Slow AI Queries', sql: 'SELECT id, latency_ms, tokens, status\nFROM queries_log\nWHERE latency_ms > 500\nORDER BY latency_ms DESC;' },
      { label: 'SHOW TABLES', sql: 'SHOW TABLES;' },
    ];

    this.overlay.innerHTML = `
      <div class="panel-card wide">
        <div class="panel-head">
          <div>
            <h2>Live In-Browser SQL Sandbox (100% Offline)</h2>
            <p class="muted">Execute real SELECT, JOIN, GROUP BY, HAVING, ORDER BY, LIMIT, INSERT, UPDATE, and DELETE queries against 5 Academy tables.</p>
          </div>
          <div class="stage-btns">
            <button type="button" class="btn-ghost" data-sql-reset="1">Reset DB</button>
            <button type="button" class="btn-ghost" data-close="1">Close</button>
          </div>
        </div>
        <div class="schema-strip">
          <code>students</code> · <code>departments</code> · <code>courses</code> · <code>enrollments</code> · <code>queries_log</code>
        </div>
        <div class="filter-row">
          ${presets.map((p, i) => `<button type="button" class="chip-btn" data-preset="${i}">${p.label}</button>`).join('')}
        </div>
        <textarea id="sandbox-sql" class="code-editor tall" spellcheck="false" aria-label="SQL Sandbox editor">${escapeHtml(this.sqlDraft)}</textarea>
        <div class="stage-btns" style="margin-top:10px">
          <button type="button" class="btn-primary" id="btn-run-sql">Run Query</button>
        </div>
        <div id="sql-sandbox-out" class="sql-preview-wrap" style="margin-top:12px">${this.sqlOutHtml}</div>
      </div>
    `;

    const textarea = this.overlay.querySelector('#sandbox-sql') as HTMLTextAreaElement;
    textarea.addEventListener('input', () => {
      this.sqlDraft = textarea.value;
    });

    this.overlay.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.preset);
        this.sqlDraft = presets[idx].sql;
        this.cb.onAudio('click');
        this.renderSqlLab();
        this.runSandboxSql();
      });
    });

    this.overlay.querySelector('[data-sql-reset]')?.addEventListener('click', () => {
      this.sqlDb = createAcademyDatabase();
      this.sqlOutHtml = '<div class="diff-ok">✓ Database reset to default seed state.</div>';
      this.renderSqlLab();
    });

    this.overlay.querySelector('#btn-run-sql')?.addEventListener('click', () => this.runSandboxSql());
    this.bindClose();
  }

  private runSandboxSql(): void {
    const res = executeSql(this.sqlDraft, this.sqlDb);
    if (!res.ok) {
      this.sqlOutHtml = `<div class="diff-err">✗ ${escapeHtml(res.message)}</div>`;
    } else {
      this.sqlOutHtml = `
        <div class="diff-ok">✓ ${escapeHtml(res.message)}</div>
        ${
          res.rows.length > 0
            ? `<table class="sql-table">
                <thead><tr>${res.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>
                <tbody>${res.rows
                  .map(
                    (row) =>
                      `<tr>${res.columns.map((c) => `<td>${escapeHtml(String(row[c] ?? 'NULL'))}</td>`).join('')}</tr>`,
                  )
                  .join('')}</tbody>
              </table>`
            : ''
        }`;
    }
    const out = this.overlay.querySelector('#sql-sandbox-out');
    if (out) out.innerHTML = this.sqlOutHtml;
    this.cb.onAudio('click');
  }

  private renderFastTravelMap(save: GameSaveState): void {
    this.overlay.innerHTML = `
      <div class="panel-card wide">
        <div class="panel-head">
          <div>
            <h2>World Fast-Travel Map</h2>
            <p class="muted">Jump straight to any biome portal or check your badge progression.</p>
          </div>
          <button type="button" class="btn-ghost" data-close="1">Close</button>
        </div>
        <div class="map-grid">
          ${BIOME_LIST.map((b) => {
            const mons = ALL_BYTEMON.filter((m) => m.biome === b.id);
            const caughtCount = mons.filter((m) => save.capturedIds.includes(m.id)).length;
            const hasBadge = b.id === 'hub' || save.badges.includes(b.badgeName);
            const isHere = save.currentBiome === b.id;
            const envUrl = resolveBiomeEnvUrl(b.id);
            return `
              <div class="biome-card ${isHere ? 'current' : ''}" style="--bm-accent:${b.accentHex}">
                ${envUrl ? `<img src="${envUrl}" alt="${escapeHtml(b.name)}" class="biome-card-banner" referrerpolicy="no-referrer" />` : ''}
                <div class="biome-card-top">
                  <strong>${escapeHtml(b.name)}</strong>
                  <span class="bm-badge">${hasBadge ? '★ BADGE' : escapeHtml(b.shortName)}</span>
                </div>
                <p class="muted">${escapeHtml(b.subtitle)}</p>
                <div class="biome-meta">
                  <span>${escapeHtml(b.trackLabel)}</span>
                  <span>${b.id === 'hub' ? 'Safe Hub' : `${caughtCount}/${mons.length} ByteMon`}</span>
                </div>
                <div class="biome-card-foot">
                  <span class="salary-chip">${escapeHtml(b.salaryMilestone)}</span>
                  <button type="button" class="btn-primary sm" data-warp="${b.id}">${isHere ? 'Here' : 'Travel'}</button>
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>
    `;
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-warp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const biome = btn.dataset.warp as BiomeId;
        this.cb.onAudio('portal');
        this.close();
        this.cb.onWarp(biome);
      });
    });
    this.bindClose();
  }

  private renderRoadmap(save: GameSaveState): void {
    const readiness = evaluateSalaryReadiness(save.badges, save.capturedIds.length, save.bossDefeated);
    this.overlay.innerHTML = `
      <div class="panel-card wide">
        <div class="panel-head">
          <div>
            <h2>$4,000–$5,000/Month AI Engineer Readiness Roadmap</h2>
            <p class="muted">Current Tier: <strong>${escapeHtml(readiness.tier)}</strong> · Estimated Band: <strong>${escapeHtml(readiness.estimate)}</strong> (${readiness.percent}%)</p>
          </div>
          <button type="button" class="btn-ghost" data-close="1">Close</button>
        </div>
        <div class="hp-track" style="height:12px;margin-bottom:16px">
          <div class="hp-fill player" style="width:${readiness.percent}%"></div>
        </div>
          <div class="roadmap-list">
          ${CAREER_ROADMAP.map((step) => {
            const done = save.completedDeliverables.includes(step.id);
            const badged = step.requiredBadge ? save.badges.includes(step.requiredBadge) : false;
            return `
              <div class="roadmap-row ${done || badged ? 'done' : ''}">
                <label class="roadmap-check">
                  <input type="checkbox" data-deliv="${step.id}" ${done ? 'checked' : ''} />
                  <span>
                    <strong>${escapeHtml(step.month)}: ${escapeHtml(step.title)}</strong>
                    <small class="salary-chip">${escapeHtml(step.salaryBand)}</small>
                  </span>
                </label>
                <p class="muted">${step.skills.map(escapeHtml).join(' · ')}</p>
                <div class="roadmap-foot">
                  <span>Deliverable: ${escapeHtml(step.deliverable)}</span>
                  <button type="button" class="btn-ghost sm" data-warp="${step.targetBiome}">Train in Biome</button>
                </div>
              </div>`;
          }).join('')}
        </div>
        <div class="career-why-box">
          <h3>Why Engineers Still Earn $4,000–$5,000+/mo in the AI Era</h3>
          <p class="muted">AI writes boilerplate quickly — companies pay real money for <strong>data modeling, debugging production incidents, security &amp; prompt-injection defense, automated eval suites, latency/cost tuning, and shipping reliable end-to-end systems.</strong></p>
        </div>
        <h3 style="margin:14px 0 8px;font-size:15px">3 Portfolio Capstone Blueprints</h3>
        <div class="map-grid">
          ${PORTFOLIO_CAPSTONES.map(
            (cap) => `
            <article class="biome-card">
              <div class="biome-card-top">
                <strong>${escapeHtml(cap.title)}</strong>
                <span class="salary-chip">${escapeHtml(cap.targetBand)}</span>
              </div>
              <p class="muted" style="font-size:11px">${escapeHtml(cap.stack)}</p>
              <code class="mini-code">${escapeHtml(cap.architecture)}</code>
              <p class="dex-desc">${escapeHtml(cap.whyClientsPay)}</p>
            </article>`,
          ).join('')}
        </div>
      </div>
    `;
    this.overlay.querySelectorAll<HTMLInputElement>('[data-deliv]').forEach((inp) => {
      inp.addEventListener('change', () => {
        this.cb.onAudio('click');
        this.cb.onToggleDeliverable(inp.dataset.deliv ?? '');
        this.renderRoadmap(this.cb.getSave());
      });
    });
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-warp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.close();
        this.cb.onWarp(btn.dataset.warp as BiomeId);
      });
    });
    this.bindClose();
  }

  private renderDojo(save: GameSaveState): void {
    const entries = [...save.weakSkills].sort((a, b) => b.misses - a.misses);
    this.overlay.innerHTML = `
      <div class="panel-card wide">
        <div class="panel-head">
          <div>
            <h2>Weak Skills Spaced-Repetition Dojo</h2>
            <p class="muted">Every missed challenge in battle is logged here so you can drill weak spots until they stick.</p>
          </div>
          <button type="button" class="btn-ghost" data-close="1">Close</button>
        </div>
        ${
          entries.length === 0
            ? `<div class="empty-dojo"><strong>No weak skills logged yet!</strong><p class="muted">Miss a challenge in any battle (Label Match, Code Strike, or Debug Boss Fix) and it will appear here for focused rematch drills.</p></div>`
            : `<div class="roadmap-list" style="margin-top:12px">
                ${entries
                  .map(
                    (e) => `
                  <div class="roadmap-row">
                    <div class="roadmap-foot">
                      <div>
                        <strong>${escapeHtml(e.byteMonName)}</strong>
                        <span class="lang-tag">${escapeHtml(e.mode.toUpperCase())}</span>
                        <span class="bm-badge" style="margin-left:6px">${escapeHtml(e.biome.toUpperCase())}</span>
                        <div class="muted" style="margin-top:4px">Missed ${e.misses}× · Drill this exact challenge mode to master it.</div>
                      </div>
                      <div class="stage-btns">
                        <button type="button" class="btn-ghost sm" data-dojo-clear="${escapeHtml(e.key)}">Mark Mastered</button>
                        <button type="button" class="btn-primary sm" data-dojo-drill="${escapeHtml(e.byteMonId)}" data-dojo-mode="${e.mode}">Drill Now</button>
                      </div>
                    </div>
                  </div>`,
                  )
                  .join('')}
              </div>`
        }
      </div>
    `;
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-dojo-clear]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onAudio('click');
        this.cb.onClearWeakSkill(btn.dataset.dojoClear ?? '');
        this.renderDojo(this.cb.getSave());
      });
    });
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-dojo-drill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const spec = ALL_BYTEMON.find((b) => b.id === btn.dataset.dojoDrill);
        const mode = btn.dataset.dojoMode as BattleMode;
        if (spec) {
          this.close();
          this.cb.onBattle(spec, mode);
        }
      });
    });
    this.bindClose();
  }

  private renderCreatorStudio(): void {
    const overrides = listCustomAssetOverrides();
    this.overlay.innerHTML = `
      <div class="panel-card wide">
        <div class="panel-head">
          <div>
            <h2>Creator Asset Studio (Nano Banana 2.0 &amp; OmniFlash)</h2>
            <p class="muted">Upload live local previews or copy ready-to-paste figurine &amp; 5-second boss intro prompts.</p>
          </div>
          <div class="stage-btns">
            <button type="button" class="chip-btn ${this.creatorTab === 'upload' ? 'active' : ''}" data-creator-tab="upload">Live Uploader</button>
            <button type="button" class="chip-btn ${this.creatorTab === 'prompts' ? 'active' : ''}" data-creator-tab="prompts">Prompt Library (${ASSET_PROMPT_PACK.length})</button>
            <button type="button" class="btn-ghost" data-close="1">Close</button>
          </div>
        </div>
        ${
          this.creatorTab === 'prompts'
            ? `
          <div class="schema-strip" style="margin-bottom:10px">
            <strong>Global Style Suffix:</strong> ${escapeHtml(GLOBAL_STYLE_SUFFIX)}<br/>
            <strong>Negative Prompt:</strong> ${escapeHtml(GLOBAL_NEGATIVE_PROMPT)}
          </div>
          <div class="dex-grid">
            ${ASSET_PROMPT_PACK.map(
              (entry) => `
              <article class="prompt-card">
                <div class="biome-card-top">
                  <strong>${escapeHtml(entry.title)}</strong>
                  <span class="bm-badge">${entry.category.toUpperCase()}</span>
                </div>
                <pre>${escapeHtml(`${entry.imagePrompt}, ${GLOBAL_STYLE_SUFFIX}`)}</pre>
                <div class="stage-btns">
                  <button type="button" class="chip-btn" data-copy-prompt="${entry.id}" data-kind="img">Copy Image Prompt</button>
                  ${entry.videoBeatPrompt ? `<button type="button" class="chip-btn" data-copy-prompt="${entry.id}" data-kind="vid">Copy 5s I2V Beat</button>` : ''}
                </div>
              </article>`,
            ).join('')}
          </div>`
            : `
          <div class="creator-controls">
            <label class="muted" style="display:block;margin-bottom:6px">Target ByteMon / Cutscene Slot</label>
            <select id="creator-target" class="text-input">
              <option value="autoslop">Final Boss Cutscene &amp; Portrait (#18 Hallucinatron Prime)</option>
              ${ALL_BYTEMON.filter((b) => b.id !== 'autoslop')
                .map((b) => `<option value="${b.id}">#${String(b.number).padStart(2, '0')} ${escapeHtml(b.name)} (${b.biome.toUpperCase()})</option>`)
                .join('')}
            </select>
          </div>
          <div id="creator-dropzone" class="creator-dropzone">
            <strong>Drag &amp; drop a local asset file here</strong>
            <span class="muted">Supports .png, .webp, .jpg portraits or .mp4 / .webm cutscene loops (stored in memory for live preview)</span>
            <input type="file" id="creator-file-input" accept="image/png,image/webp,image/jpeg,video/mp4,video/webm,.glb" />
          </div>
          <div id="creator-status" class="muted" style="margin-top:8px">${escapeHtml(this.lastCreatorStatus)}</div>
          <h3 style="margin:14px 0 8px;font-size:14px">Active Live Overrides (${overrides.length})</h3>
          <div class="roadmap-list">
            ${
              overrides.length === 0
                ? '<p class="muted">No custom overrides active yet — using bundled key art &amp; stylized procedural fallbacks.</p>'
                : overrides
                    .map(
                      ([id, ov]) => `
                    <div class="roadmap-row">
                      <div class="roadmap-foot" style="align-items:center;gap:12px">
                        <div style="display:flex;align-items:center;gap:12px">
                          ${
                            ov.spriteUrl
                              ? `<img src="${escapeHtml(ov.spriteUrl)}" alt="${escapeHtml(id)} preview" referrerpolicy="no-referrer" style="width:64px;height:64px;object-fit:cover;border-radius:10px;border:1px solid rgba(255,255,255,0.2)" />`
                              : ov.introVideoUrl
                                ? `<video src="${escapeHtml(ov.introVideoUrl)}" controls autoplay loop muted playsinline style="width:128px;height:72px;object-fit:cover;border-radius:10px;border:1px solid rgba(255,255,255,0.2)"></video>`
                                : `<span class="bm-badge">GLB</span>`
                          }
                          <span><strong>${escapeHtml(id)}</strong> · ${escapeHtml(ov.fileName ?? 'Custom Asset')}</span>
                        </div>
                        <button type="button" class="btn-ghost sm danger" data-clear-asset="${escapeHtml(id)}">Remove</button>
                      </div>
                    </div>`,
                    )
                    .join('')
            }
          </div>`
        }
      </div>
    `;

    this.overlay.querySelectorAll<HTMLButtonElement>('[data-creator-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.creatorTab = btn.dataset.creatorTab as 'upload' | 'prompts';
        this.cb.onAudio('click');
        this.renderCreatorStudio();
      });
    });

    this.overlay.querySelectorAll<HTMLButtonElement>('[data-copy-prompt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const entry = ASSET_PROMPT_PACK.find((p) => p.id === btn.dataset.copyPrompt);
        if (!entry) return;
        const text =
          btn.dataset.kind === 'vid'
            ? entry.videoBeatPrompt ?? ''
            : `${entry.imagePrompt}, ${GLOBAL_STYLE_SUFFIX}\n\nNegative: ${GLOBAL_NEGATIVE_PROMPT}`;
        this.cb.onAudio('click');
        void navigator.clipboard?.writeText(text).then(() => {
          btn.textContent = 'Copied!';
          window.setTimeout(() => {
            btn.textContent = btn.dataset.kind === 'vid' ? 'Copy 5s I2V Beat' : 'Copy Image Prompt';
          }, 1400);
        }).catch(() => {
          btn.textContent = 'Ready';
        });
      });
    });

    const applyFile = (file: File) => {
      const targetEl = this.overlay.querySelector('#creator-target') as HTMLSelectElement;
      const targetId = targetEl?.value ?? 'autoslop';
      const url = URL.createObjectURL(file);
      if (file.type.startsWith('video/') || /\.(mp4|webm)$/i.test(file.name)) {
        setCustomAssetOverride(targetId, { introVideoUrl: url, fileName: file.name });
        this.lastCreatorStatus = `✓ Loaded video "${file.name}" for ${targetId}. Previewing below & in Boss Intro!`;
      } else if (file.type.startsWith('image/') || /\.(png|webp|jpg|jpeg)$/i.test(file.name)) {
        setCustomAssetOverride(targetId, { spriteUrl: url, fileName: file.name });
        this.lastCreatorStatus = `✓ Loaded portrait "${file.name}" for ${targetId}. Live in ByteDex & Battle!`;
      } else if (/\.glb$/i.test(file.name)) {
        setCustomAssetOverride(targetId, { modelUrl: url, fileName: file.name });
        this.lastCreatorStatus = `✓ Staged GLB "${file.name}" in ASSET_MANIFEST for ${targetId}.`;
      }
      this.cb.onAudio('click');
      this.renderCreatorStudio();
    };

    const dz = this.overlay.querySelector('#creator-dropzone') as HTMLElement | null;
    if (dz) {
      dz.addEventListener('dragover', (e) => {
        e.preventDefault();
        dz.classList.add('drag');
      });
      dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('drag');
        const file = e.dataTransfer?.files?.[0];
        if (file) applyFile(file);
      });
    }
    this.overlay.querySelector('#creator-file-input')?.addEventListener('change', (e) => {
      const input = e.currentTarget as HTMLInputElement;
      const file = input.files?.[0];
      if (file) applyFile(file);
    });
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-clear-asset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        clearCustomAssetOverride(btn.dataset.clearAsset ?? '');
        this.cb.onAudio('click');
        this.renderCreatorStudio();
      });
    });
    this.bindClose();
  }

  private renderCutscene(): void {
    const bossRoster = [
      { id: 'indexlord', biome: 'sql', label: 'SQL Hydra', badge: 'SQL CAVERNS · GYM BOSS', accent: '#22d3ee', desc: 'Three-headed obsidian crystal hydra fueled by unindexed N+1 queries and lock storms. Tune EXPLAIN plans & B-Tree indexes to shatter it!' },
      { id: 'asynchydra', biome: 'python', label: 'Python Serpent', badge: 'PYTHON PEAKS · GYM BOSS', accent: '#10b981', desc: 'Twin-tailed emerald cyber-serpent coiled around a golden clockwork core. Tame async race conditions & blocking loops!' },
      { id: 'eventweaver', biome: 'web', label: 'Web Kraken', badge: 'WEB HARBOR · GYM BOSS', accent: '#fb7185', desc: 'Mechanical deep-sea kraken ripping apart DOM bridges and CORS shields. Repair event delegation & security policies!' },
      { id: 'jvmwarden', biome: 'java', label: 'Java Golem', badge: 'SYSTEMS CITADEL · GYM BOSS', accent: '#f97316', desc: 'Heavy obsidian fortress golem overflowing with leaked heap cubes. Seal memory leaks and enforce SOLID boundaries!' },
      { id: 'autoslop', biome: 'ai', label: 'AI Dragon', badge: 'AI APEX · FINAL BOSS AWAKENING', accent: '#f472b6', desc: 'Hallucinatron Prime — obsidian cyber-dragon forged from unverified prompts, 429 crashes & hallucinations. Master all 5 biomes to dismantle its fortress!' },
    ];
    const activeBoss = bossRoster.find((b) => b.id === this.cutsceneBossId) ?? bossRoster[4];
    const spec = ALL_BYTEMON.find((b) => b.id === activeBoss.id);
    const customVideo = resolveCutsceneUrl('bossIntro', activeBoss.id);
    const bgImg = resolveBiomeEnvUrl(activeBoss.biome) ?? ASSET_CONFIG.keyArt.bossFortress;
    const bossPortrait = resolvePortraitUrl(activeBoss.id);
    const codeStreams = [
      'SELECT id, embedding FROM vectors ORDER BY cosine(q) DESC LIMIT 5;',
      'async def retrieve(q): return await asyncio.gather(*tasks)',
      'CREATE INDEX idx_lat ON queries_log (status, latency_ms);',
      'const safe = (el, txt) => { el.textContent = txt; };',
      'public record Chunk(String id, float[] vector) {}',
      'if (res.status === 429) await backoff(attempt++);',
    ];
    this.overlay.innerHTML = `
      <div class="cutscene-card" style="--cs-accent:${activeBoss.accent}">
        ${
          customVideo
            ? `<video src="${escapeHtml(customVideo)}" class="cutscene-bg" autoplay loop muted playsinline></video>`
            : `<img src="${bgImg}" alt="${escapeHtml(activeBoss.label)} arena backdrop" class="cutscene-bg" referrerpolicy="no-referrer" />`
        }
        ${bossPortrait && !customVideo ? `<img src="${bossPortrait}" alt="${escapeHtml(spec?.name ?? activeBoss.label)}" class="cutscene-boss-fig" referrerpolicy="no-referrer" />` : ''}
        <canvas id="cutscene-rain" class="cutscene-rain"></canvas>
        <div class="cutscene-tabs">
          ${bossRoster
            .map(
              (b) =>
                `<button type="button" class="chip-btn ${b.id === activeBoss.id ? 'active' : ''}" data-cs-boss="${b.id}">${escapeHtml(b.label)}</button>`,
            )
            .join('')}
        </div>
        <div class="cutscene-scrim">
          <div class="cutscene-badge" style="color:${activeBoss.accent}">${escapeHtml(activeBoss.badge)}</div>
          <h2>${escapeHtml(spec?.name ?? activeBoss.label)}</h2>
          <p>${escapeHtml(activeBoss.desc)}</p>
          <div class="outcome-actions">
            <button type="button" class="btn-primary" id="btn-boss-challenge">Challenge Boss Now</button>
            <button type="button" class="btn-ghost" data-close="1">Return to World</button>
          </div>
        </div>
      </div>
    `;
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-cs-boss]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cutsceneBossId = btn.dataset.csBoss ?? 'autoslop';
        this.cb.onAudio('click');
        this.clearCutsceneTimer();
        this.renderCutscene();
      });
    });
    const canvas = this.overlay.querySelector('#cutscene-rain') as HTMLCanvasElement | null;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      canvas.width = 960;
      canvas.height = 540;
      let t = 0;
      this.cutsceneTimer = window.setInterval(() => {
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.font = '600 13px monospace';
        codeStreams.forEach((line, i) => {
          const x = ((i * 170) % 920) + 12;
          const y = ((t * (1.2 + (i % 3) * 0.45) + i * 95) % 580) - 20;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(56,189,248,0.42)' : 'rgba(251,113,133,0.38)';
          ctx.fillText(line.slice(0, 28), x % 700, y);
        });
        t += 12;
      }, 60);
    }
    this.overlay.querySelector('#btn-boss-challenge')?.addEventListener('click', () => {
      if (spec) {
        this.close();
        this.cb.onBattle(spec);
      }
    });
    this.bindClose();
  }

  private renderPause(save: GameSaveState): void {
    const readiness = evaluateSalaryReadiness(save.badges, save.capturedIds.length, save.bossDefeated);
    this.overlay.innerHTML = `
      <div class="panel-card compact">
        <h2>Quest Paused &amp; Save Backup</h2>
        <div class="stat-row">
          <div class="stat-box"><strong>${save.level}</strong><span>LEVEL</span></div>
          <div class="stat-box"><strong>${save.capturedIds.length}/${ALL_BYTEMON.length}</strong><span>BYTEDEX</span></div>
          <div class="stat-box"><strong>${save.badges.length}/5</strong><span>BADGES</span></div>
        </div>
        <p class="muted" style="text-align:center">Readiness: <strong>${escapeHtml(readiness.estimate)}</strong></p>
        <div id="save-io-status" class="muted" style="text-align:center;font-size:12px;min-height:16px"></div>
        <div class="pause-actions">
          <button type="button" class="btn-primary" id="btn-pause-resume">Resume Quest</button>
          <button type="button" class="btn-ghost" id="btn-export-save">Export Save JSON</button>
          <label class="btn-ghost" style="cursor:pointer;text-align:center">
            Import Save JSON
            <input type="file" id="input-import-save" accept="application/json,.json" style="display:none" />
          </label>
          <button type="button" class="btn-ghost" id="btn-pause-title">Title Screen</button>
          <button type="button" class="btn-ghost danger" id="btn-pause-reset">Reset Progress</button>
        </div>
      </div>
    `;
    this.overlay.querySelector('#btn-pause-resume')?.addEventListener('click', () => {
      this.close();
      this.cb.onResume();
    });
    this.overlay.querySelector('#btn-export-save')?.addEventListener('click', () => {
      this.cb.onAudio('click');
      const blob = new Blob([exportSaveToJson(this.cb.getSave())], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bytemon-academy-save-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      const status = this.overlay.querySelector('#save-io-status');
      if (status) status.textContent = '✓ Save JSON downloaded.';
    });
    this.overlay.querySelector('#input-import-save')?.addEventListener('change', (e) => {
      const file = (e.currentTarget as HTMLInputElement).files?.[0];
      if (!file) return;
      void file.text().then((raw) => {
        const imported = importSaveFromJson(raw);
        const status = this.overlay.querySelector('#save-io-status');
        if (!imported) {
          if (status) status.textContent = '✗ Invalid save JSON file.';
          return;
        }
        this.cb.onAudio('portal');
        this.cb.onImportSave(imported);
        if (status) status.textContent = '✓ Progress restored from backup!';
        window.setTimeout(() => this.renderPause(this.cb.getSave()), 350);
      });
    });
    this.overlay.querySelector('#btn-pause-title')?.addEventListener('click', () => {
      this.close();
      this.cb.onTitle();
    });
    this.overlay.querySelector('#btn-pause-reset')?.addEventListener('click', () => {
      this.cb.onResetSave();
      this.close();
    });
  }

  private bindClose(): void {
    this.overlay.querySelectorAll('[data-close]').forEach((el) => {
      el.addEventListener('click', () => {
        this.cb.onAudio('click');
        this.close();
      });
    });
  }
}
