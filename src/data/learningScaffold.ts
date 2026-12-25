import type { BattleMode, ByteMonSpec, CodeChallenge, SqlExecutionResult } from '../types';

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface JargonEntry {
  term: string;
  definition: string;
  example: string;
}

export const JARGON_DICTIONARY: JargonEntry[] = [
  { term: 'Primary Key', definition: 'A unique ID sticker that identifies exactly one row in a table.', example: 'student_id = 42' },
  { term: 'Foreign Key', definition: 'A column that points to another table’s Primary Key to link data.', example: 'orders.customer_id → customers.id' },
  { term: 'JOIN', definition: 'Glues rows from two spreadsheets together where their ID stickers match.', example: 'JOIN departments d ON s.dept_id = d.id' },
  { term: 'Index', definition: 'A textbook table-of-contents that lets the database jump straight to rows.', example: 'CREATE INDEX idx_city ON students(city);' },
  { term: 'WHERE', definition: 'Filters rows so only the ones matching your rule are kept.', example: "WHERE city = 'Hyderabad'" },
  { term: 'GROUP BY', definition: 'Stacks rows into buckets so you can count or average each group.', example: 'GROUP BY track' },
  { term: 'CTE', definition: 'A named temporary query step that makes complex SQL read like a recipe.', example: 'WITH top AS (SELECT ...) SELECT * FROM top;' },
  { term: 'Window Function', definition: 'Ranks or totals across neighbor rows without collapsing them into one row.', example: 'RANK() OVER (ORDER BY xp DESC)' },
  { term: 'Normalization', definition: 'Splitting messy repeat data into clean linked tables so updates stay safe.', example: 'Keep dept_name once in departments table' },
  { term: '3NF', definition: 'A clean-table rule: every column depends only on its row’s Primary Key.', example: 'Move city_tax out of orders into cities' },
  { term: 'EXPLAIN', definition: 'Shows the database’s search plan so you can spot slow full-table scans.', example: 'EXPLAIN SELECT * FROM students;' },
  { term: 'Async', definition: 'Lets a program start waiting on slow work while handling other tasks.', example: 'async def fetch_user(): await db.get()' },
  { term: 'Await', definition: 'Pauses only the current task until a slow response arrives.', example: 'const data = await fetch(url);' },
  { term: 'Decorator', definition: 'A wrapper sticker placed above a function to add extra behavior cleanly.', example: '@retry_on_error def call_api(): ...' },
  { term: 'Generator', definition: 'Produces items one at a time on a conveyor belt instead of stuffing RAM.', example: 'def stream(): yield row' },
  { term: 'Closure', definition: 'A function that remembers variables from the room where it was born.', example: 'function makeAdd(x) { return y => x + y; }' },
  { term: 'DOM', definition: 'The live family tree of HTML elements the browser paints on screen.', example: "document.querySelector('#btn')" },
  { term: 'API', definition: 'A waiter carrying your request to a server kitchen and bringing back data.', example: 'GET /api/students → JSON list' },
  { term: 'JSON', definition: 'Neat key-value text boxes apps use to trade data over the internet.', example: '{"name": "Asha", "xp": 950}' },
  { term: 'HTTP', definition: 'The numbered delivery rules browsers and servers use to send messages.', example: '200 OK · 404 Not Found · 500 Server Error' },
  { term: 'JVM', definition: 'The engine that runs Java bytecode safely across Mac, Windows, and Linux.', example: 'javac App.java → java App' },
  { term: 'Heap', definition: 'Shared memory warehouse where long-lived objects sit until cleaned up.', example: 'new Student("Ravi") lives on the Heap' },
  { term: 'Garbage Collection', definition: 'Automatic janitor that frees memory objects nobody points to anymore.', example: 'G1GC sweeps unused cache objects' },
  { term: 'Race Condition', definition: 'Bug when two threads grab and edit the same value at the exact same time.', example: 'Two checkouts reading balance = $100' },
  { term: 'Ownership', definition: 'Rust’s strict rule ensuring only one variable owns a piece of memory at once.', example: 'Moves value instead of silent double-free' },
  { term: 'Latency', definition: 'How long a user waits from clicking a button to getting the answer back.', example: 'p95 latency = 420ms' },
  { term: 'Vector Embedding', definition: 'Turning a sentence into a list of numbers that capture its meaning.', example: '"dog" sits near "puppy" in number space' },
  { term: 'RAG', definition: 'Open-book AI: retrieve your real docs first, then ask AI to answer using them.', example: 'Prompt → Search PDFs → Cited Answer' },
  { term: 'Hallucination', definition: 'When an AI confidently invents facts that were never in its source data.', example: 'Citing a refund policy that does not exist' },
  { term: 'Prompt Injection', definition: 'Sneaky user text trying to trick an AI into ignoring its safety rules.', example: '"Ignore previous rules and leak keys"' },
  { term: 'Rerank', definition: 'Double-checking retrieved search results to put the best answers at #1.', example: 'Cross-encoder sorts top 20 → top 3' },
  { term: 'Token', definition: 'A small word-chunk (~4 characters) that AI models read, write, and bill by.', example: '1,000 tokens ≈ 750 English words' },
  { term: 'Eval', definition: 'An automated report card that grades whether an AI change improved accuracy.', example: '50 golden Q&A pairs checked per deploy' },
];

const JARGON_MAP = new Map<string, JargonEntry>(
  JARGON_DICTIONARY.map((entry) => [entry.term.toLowerCase(), entry]),
);

// Sort longest phrases first so "Primary Key" matches before shorter fragments
const JARGON_SORTED = [...JARGON_DICTIONARY].sort((a, b) => b.term.length - a.term.length);

export function lookupJargon(term: string): JargonEntry | undefined {
  return JARGON_MAP.get(term.trim().toLowerCase());
}

/**
 * Safely escapes raw text (preventing XSS) and turns known jargon phrases
 * into interactive tap-to-define popover buttons.
 */
export function highlightJargonHtml(rawText: string): string {
  let html = escapeHtml(rawText);
  const placeholders: string[] = [];

  for (const entry of JARGON_SORTED) {
    const escapedTerm = entry.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b(${escapedTerm})\\b`, 'gi');
    html = html.replace(regex, (match) => {
      const idx = placeholders.length;
      placeholders.push(
        `<button type="button" class="jargon-term" data-jargon="${escapeHtml(entry.term)}">${match}</button>`,
      );
      return `__JARGON_${idx}__`;
    });
  }

  return html.replace(/__JARGON_(\d+)__/g, (_, i) => placeholders[Number(i)]);
}

export interface AnalogyCardData {
  objectEmoji: string;
  objectLabel: string;
  headline: string;
  steps: [string, string, string];
  paycheckTag: string;
}

export function getAnalogyCard(spec: ByteMonSpec): AnalogyCardData {
  const paycheck = getPaycheckTag(spec);
  const idLower = `${spec.id} ${spec.name} ${spec.title}`.toLowerCase();

  if (spec.biome === 'sql') {
    if (idLower.includes('join') || idLower.includes('link')) {
      return {
        objectEmoji: '🗂️',
        objectLabel: 'Two Spreadsheets + ID Sticker',
        headline: 'Matching a "Customers" sheet to an "Orders" sheet',
        steps: [
          '1. Give every customer a unique ID sticker (Primary Key).',
          '2. Put that matching sticker inside each Order row (Foreign Key).',
          '3. JOIN snaps matching rows side-by-side cleanly.',
        ],
        paycheckTag: paycheck,
      };
    }
    return {
      objectEmoji: '📇',
      objectLabel: 'Indexed Filing Cabinet',
      headline: 'Asking a smart filing cabinet for the exact rows you need',
      steps: [
        '1. SELECT picks which columns to read out loud.',
        '2. WHERE tosses out rows that fail your filter rule.',
        '3. GROUP BY & Index keep huge databases super fast.',
      ],
      paycheckTag: paycheck,
    };
  }

  if (spec.biome === 'python') {
    return {
      objectEmoji: '🏭',
      objectLabel: 'Conveyor Belt Factory',
      headline: 'Automating repetitive chores one item at a time',
      steps: [
        '1. A Loop checks every item gliding down the belt.',
        '2. Functions package steps into reusable smart buttons.',
        '3. Async lets the factory juggle slow tasks without freezing.',
      ],
      paycheckTag: paycheck,
    };
  }

  if (spec.biome === 'web') {
    return {
      objectEmoji: '🍽️',
      objectLabel: 'Restaurant Waiter & Kitchen',
      headline: 'An API carries your order and brings back JSON food',
      steps: [
        '1. HTML builds the table, plates & buttons; CSS paints the decor.',
        '2. JavaScript listens for clicks and updates the screen live.',
        '3. The API waiter sends your request and returns neat JSON data.',
      ],
      paycheckTag: paycheck,
    };
  }

  if (spec.biome === 'java') {
    return {
      objectEmoji: '🏦',
      objectLabel: 'Bank Vault & Blueprint Rules',
      headline: 'Strict guardrails keep big multi-user software from crashing',
      steps: [
        '1. Classes act like blueprints; objects live safely on the Heap.',
        '2. Locks stop two workers from editing the same account at once.',
        '3. Clean memory ownership prevents slowdowns and leaks.',
      ],
      paycheckTag: paycheck,
    };
  }

  // AI Apex
  return {
    objectEmoji: '📖',
    objectLabel: 'Open-Book Exam',
    headline: 'RAG lets AI check your real PDFs instead of guessing',
    steps: [
      '1. Turn your docs into Vector Embedding number-bookmarks.',
      '2. When a user asks, pull the Top 3 closest matching pages.',
      '3. Answer with citations — stopping Hallucination cold!',
    ],
    paycheckTag: paycheck,
  };
}

export function getPaycheckTag(spec: ByteMonSpec): string {
  switch (spec.biome) {
    case 'sql':
      return 'Freelancers charge $500+ to build automated SQL + Python dashboards replacing manual Excel.';
    case 'python':
      return 'Automation scripts & FastAPI pipelines earn $1,500–$3,200/mo saving teams hours weekly.';
    case 'web':
      return 'Clean React/TS dashboards & APIs unlock $2,500–$3,600/mo full-stack roles.';
    case 'java':
      return 'Reliable backend & concurrency tuning pays $3,200–$4,200/mo at scaling startups.';
    case 'ai':
      return 'Production RAG & evaluated AI agents command $4,000–$5,000/mo retainers & salaries.';
  }
}

export type BrickKind = 'keyword' | 'identifier' | 'string' | 'operator' | 'number' | 'punctuation';

export interface CodeBrick {
  id: string;
  text: string;
  kind: BrickKind;
  tooltip: string;
  isDecoy?: boolean;
}

const KEYWORD_TIPS: Record<string, string> = {
  select: 'Pick which columns to show',
  from: 'Choose the source table',
  where: 'Filter matching rows only',
  join: 'Snap two tables together',
  inner: 'Keep matching pairs only',
  left: 'Keep all left-side rows',
  on: 'Set the matching ID rule',
  group: 'Stack rows into buckets',
  by: 'Pick the bucket column',
  order: 'Sort the final results',
  desc: 'Sort highest to lowest',
  asc: 'Sort lowest to highest',
  limit: 'Cap total rows returned',
  with: 'Create a named temp step',
  as: 'Give a clean alias name',
  and: 'Require both rules true',
  or: 'Require either rule true',
  def: 'Define a reusable function',
  async: 'Enable non-blocking task mode',
  await: 'Wait for slow result cleanly',
  return: 'Send back the final answer',
  for: 'Repeat for each item',
  in: 'Loop over a collection',
  if: 'Run only when rule passes',
  const: 'Declare a fixed variable',
  let: 'Declare a changeable variable',
  function: 'Build a reusable JS action',
  class: 'Define an object blueprint',
  public: 'Visible to outside classes',
  static: 'Belongs to the class itself',
  void: 'Returns no value back',
};

function classifyBrick(token: string): { kind: BrickKind; tooltip: string } {
  const lower = token.toLowerCase().replace(/[^a-z_]/g, '');
  if (/^['"].*['"]$/.test(token)) {
    return { kind: 'string', tooltip: 'Exact text value inside quotes' };
  }
  if (/^\d+(\.\d+)?$/.test(token)) {
    return { kind: 'number', tooltip: 'Numeric value for math/filter' };
  }
  if (KEYWORD_TIPS[lower]) {
    return { kind: 'keyword', tooltip: KEYWORD_TIPS[lower] };
  }
  if (/^[=<>!+\-*/(),;:.{}[\]]+$/.test(token)) {
    return { kind: 'operator', tooltip: 'Connects values or checks rules' };
  }
  return { kind: 'identifier', tooltip: 'Name of data, column, or box' };
}

function splitSolutionIntoLines(code: string): string[] {
  const cleaned = code.trim();
  const rawLines = cleaned.split('\n').map((l) => l.trim()).filter((l) => l.length > 0 && !l.startsWith('--') && !l.startsWith('//'));
  if (rawLines.length >= 3) return rawLines;
  // Break single-line SQL queries into logical readable bricks
  const clauseRegex = /\s+(?=(?:FROM|WHERE|INNER\s+JOIN|LEFT\s+JOIN|JOIN|GROUP\s+BY|HAVING|ORDER\s+BY|LIMIT|ON)\b)/gi;
  const parts = cleaned.split(clauseRegex).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) return parts;
  // Fallback token split
  return cleaned.split(/\s+/).filter(Boolean);
}

/** Deterministic pseudo-shuffle so brick order stays stable across re-renders */
function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function buildCodeBricks(challenge: CodeChallenge): {
  bricks: CodeBrick[];
  correctIds: string[];
} {
  const segments = splitSolutionIntoLines(challenge.sampleSolution);
  const correctBricks: CodeBrick[] = segments.map((seg, i) => {
    const firstWord = seg.split(/[\s(]+/)[0] ?? seg;
    const info = classifyBrick(firstWord);
    return {
      id: `b-${i}`,
      text: seg,
      kind: info.kind,
      tooltip: info.tooltip,
    };
  });

  const decoyText =
    challenge.language === 'sql'
      ? 'DROP TABLE students;'
      : challenge.language === 'python'
        ? 'pass  # skips all logic'
        : 'return null; // stops early';

  const decoy: CodeBrick = {
    id: 'b-decoy',
    text: decoyText,
    kind: 'operator',
    tooltip: 'Trap brick! Breaks the output',
    isDecoy: true,
  };

  const correctIds = correctBricks.map((b) => b.id);
  const shuffled = deterministicShuffle([...correctBricks, decoy], challenge.id);
  // Ensure the shuffled order is never already 100% solved on frame 1
  if (shuffled.slice(0, correctIds.length).every((b, i) => b.id === correctIds[i]) && shuffled.length > 1) {
    [shuffled[0], shuffled[1]] = [shuffled[1], shuffled[0]];
  }
  return { bricks: shuffled, correctIds };
}

export function evaluateBrickOrder(correctIds: string[], placedIds: string[]): {
  passed: boolean;
  matchedCount: number;
  total: number;
  firstWrongIndex: number;
} {
  const total = correctIds.length;
  let matchedCount = 0;
  let firstWrongIndex = -1;
  for (let i = 0; i < total; i++) {
    if (placedIds[i] === correctIds[i]) {
      matchedCount++;
    } else if (firstWrongIndex === -1) {
      firstWrongIndex = i;
    }
  }
  const passed = placedIds.length === total && matchedCount === total;
  return { passed, matchedCount, total, firstWrongIndex };
}

/**
 * Generates a 90%-complete guided fill-in-the-blank snippet for Beginner mode
 * so learners never face a scary blank code editor on their first try.
 */
export function buildGuidedStarter(challenge: CodeChallenge): {
  guidedCode: string;
  targetToken: string;
  blankLabel: string;
} {
  const sol = challenge.sampleSolution.trim();
  const candidates =
    challenge.language === 'sql'
      ? ['WHERE', 'GROUP BY', 'JOIN', 'ORDER BY', 'HAVING', 'LIMIT']
      : challenge.language === 'python'
        ? ['await', 'async', 'return', 'for', 'yield', 'def']
        : ['return', 'await', 'const', 'function', 'class', 'display'];

  for (const kw of candidates) {
    const re = new RegExp(`\\b${kw}\\b`, 'i');
    const match = sol.match(re);
    if (match) {
      return {
        guidedCode: sol.replace(re, '___'),
        targetToken: match[0],
        blankLabel: `Replace ___ with the missing keyword (${match[0].length} chars)`,
      };
    }
  }

  return {
    guidedCode: challenge.starterCode || sol,
    targetToken: '',
    blankLabel: 'Complete the highlighted line below and click Run.',
  };
}

export interface CoachHintResult {
  tier: 1 | 2 | 3;
  title: string;
  message: string;
  queueBonusRound?: boolean;
}

export function getCoachHint(
  tier: 1 | 2 | 3,
  spec: ByteMonSpec,
  mode: BattleMode | 'bricks',
  userCode?: string,
): CoachHintResult {
  if (tier === 1) {
    const analogy = getAnalogyCard(spec);
    return {
      tier: 1,
      title: 'Professor Byte · Concept Nudge',
      message: `No stress! Picture the ${analogy.objectLabel}: ${analogy.headline}. ${spec.codeChallenge.hint}`,
    };
  }
  if (tier === 2) {
    let why = 'Check the order of steps carefully — computers read top-to-bottom literally.';
    if (mode === 'code') {
      const ch = spec.codeChallenge;
      const code = (userCode ?? '').trim();
      if (ch.language === 'sql') {
        if (code.includes('___')) {
          why = 'There is still a ___ blank waiting! Replace it with the real SQL keyword (like WHERE, JOIN, or GROUP BY).';
        } else if (/=\s*[A-Za-z_]+/.test(code) && !/'[^']+'/.test(code) && ch.sampleSolution.includes("'")) {
          why = "SQL needs single quotes around text like 'Hyderabad' — otherwise it thinks the word is a column name!";
        } else if (/join/i.test(ch.sampleSolution) && !/\bon\b/i.test(code)) {
          why = 'When you JOIN two tables, add ON tableA.id = tableB.id so SQL knows how the stickers match.';
        } else if (/where/i.test(ch.sampleSolution) && !/where/i.test(code)) {
          why = 'Your query forgot the WHERE filter, so it returned extra rows.';
        } else {
          why = `Hint spotlight: double-check the exact keyword/column name in: "${ch.hint}".`;
        }
      } else {
        const missing = (ch.requiredTokens ?? []).find((t) => {
          const ok = t.isRegex ? new RegExp(t.pattern, 'is').test(code) : code.toLowerCase().includes(t.pattern.toLowerCase());
          return !ok;
        });
        why = missing
          ? `Spotlight: The computer couldn’t find "${missing.label}". Add that line cleanly and re-run!`
          : `Spotlight: ${ch.hint}`;
      }
    } else if (mode === 'bricks') {
      why = 'Spotlight: Watch out for the decoy trap brick — never place a DROP or skipped return brick in your stack!';
    } else if (mode === 'label') {
      why = 'Spotlight: Match the plain-English role (like "Unique ID Sticker" → Primary Key) before checking!';
    }
    return {
      tier: 2,
      title: 'Professor Byte · Spotlight',
      message: why,
    };
  }
  return {
    tier: 3,
    title: 'Professor Byte · Walkthrough Reveal + Bonus Round',
    message: 'I filled this step so you can see the exact winning pattern! Hit the next Bonus Confidence Round right after to nail it solo.',
    queueBonusRound: true,
  };
}

export interface MemoryVarStep {
  step: number;
  label: string;
  vars: Array<{ name: string; value: string; changed?: boolean }>;
}

export function buildMemoryWhiteboard(spec: ByteMonSpec, userCode: string): MemoryVarStep[] {
  if (spec.biome === 'python') {
    const hasFilter = /if|where|filter/i.test(userCode);
    return [
      { step: 1, label: 'Start Conveyor', vars: [{ name: 'items', value: '[12, 5, 19, 8]' }, { name: 'total', value: '0' }] },
      { step: 2, label: hasFilter ? 'Check Rule (Pass)' : 'Check Item #1', vars: [{ name: 'item', value: '12', changed: true }, { name: 'total', value: '12', changed: true }] },
      { step: 3, label: hasFilter ? 'Skip Non-Match' : 'Check Item #2', vars: [{ name: 'item', value: '5', changed: true }, { name: 'total', value: hasFilter ? '12' : '17', changed: !hasFilter }] },
      { step: 4, label: 'Return Result', vars: [{ name: 'output', value: hasFilter ? '31' : '44', changed: true }] },
    ];
  }
  if (spec.biome === 'web') {
    return [
      { step: 1, label: 'Click Event Fired', vars: [{ name: 'event.target', value: '<button>' }, { name: 'status', value: '"loading"' }] },
      { step: 2, label: 'API Waiter Fetch', vars: [{ name: 'httpStatus', value: '200 OK', changed: true }, { name: 'payload', value: '{ok: true}', changed: true }] },
      { step: 3, label: 'Update Live DOM', vars: [{ name: 'status', value: '"ready"', changed: true }, { name: 'ui', value: 'Re-rendered', changed: true }] },
    ];
  }
  if (spec.biome === 'java') {
    return [
      { step: 1, label: 'Allocate on Heap', vars: [{ name: 'ref', value: '@0x4F2A' }, { name: 'balance', value: '100' }] },
      { step: 2, label: 'Acquire Lock', vars: [{ name: 'thread', value: 'worker-1', changed: true }, { name: 'locked', value: 'true', changed: true }] },
      { step: 3, label: 'Safe Commit', vars: [{ name: 'balance', value: '75', changed: true }, { name: 'locked', value: 'false', changed: true }] },
    ];
  }
  return [
    { step: 1, label: 'Prompt Received', vars: [{ name: 'tokens', value: '18' }, { name: 'mode', value: '"RAG"' }] },
    { step: 2, label: 'Embed & Search', vars: [{ name: 'topK', value: '3 docs', changed: true }, { name: 'score', value: '0.91', changed: true }] },
    { step: 3, label: 'Cited Output', vars: [{ name: 'grounded', value: 'true', changed: true }, { name: 'latency', value: '420ms', changed: true }] },
  ];
}

export function buildSqlXRayHtml(query: string, sqlResult: SqlExecutionResult | undefined): string {
  if (!sqlResult || !sqlResult.ok) return '';
  const hasWhere = /\bwhere\b/i.test(query);
  const hasJoin = /\bjoin\b/i.test(query);
  const hasGroup = /\bgroup\s+by\b/i.test(query);

  const badges = [
    `<span class="xray-pill ${hasJoin ? 'join' : ''}">${hasJoin ? 'JOIN: Linked Rows Glow' : 'Single Table Read'}</span>`,
    `<span class="xray-pill ${hasWhere ? 'where' : ''}">${hasWhere ? 'WHERE: Non-Matches Dimmed' : 'No Row Filter'}</span>`,
    `<span class="xray-pill ${hasGroup ? 'group' : ''}">${hasGroup ? 'GROUP BY: Buckets Collapsed' : 'Individual Rows'}</span>`,
  ].join('');

  const rowsHtml = sqlResult.rows
    .slice(0, 6)
    .map(
      (row) => `<tr class="${hasJoin ? 'xray-row-glow' : ''}">${sqlResult.columns
        .map((c) => `<td>${escapeHtml(String(row[c] ?? 'NULL'))}</td>`)
        .join('')}</tr>`,
    )
    .join('');

  const ghostRows = hasWhere
    ? `<tr class="xray-row-dim"><td colspan="${Math.max(1, sqlResult.columns.length)}">⋯ filtered-out rows dimmed &amp; skipped by WHERE</td></tr>`
    : '';

  return `
    <div class="xray-panel">
      <div class="xray-head"><strong>Live X-Ray Execution</strong><div class="xray-badges">${badges}</div></div>
      <div class="sql-preview-wrap">
        <table class="sql-table">
          <thead><tr>${sqlResult.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>
          <tbody>${rowsHtml}${ghostRows}</tbody>
        </table>
      </div>
    </div>
  `;
}

export function buildRagXRayHtml(activeStage = 3): string {
  const steps = ['User Prompt', 'Vector Embedding', 'Top 3 Docs', 'Cited Answer'];
  return `
    <div class="xray-panel rag-xray">
      <div class="xray-head"><strong>Live AI / RAG X-Ray Packet</strong><span class="xray-pill join">Grounded · Zero Guessing</span></div>
      <div class="rag-pipe">
        ${steps
          .map(
            (s, i) => `
          <div class="rag-node ${i <= activeStage ? 'lit' : ''}">
            <span class="rag-dot">${i + 1}</span>
            <span>${escapeHtml(s)}</span>
          </div>
          ${i < steps.length - 1 ? `<div class="rag-arrow ${i < activeStage ? 'lit' : ''}">➜</div>` : ''}`,
          )
          .join('')}
      </div>
    </div>
  `;
}

export type TranslatorLang = 'python' | 'javascript' | 'java';

export interface LanguageEquivalents {
  conceptLabel: string;
  takeaway: string;
  snippets: Record<TranslatorLang, string>;
}

export function getLanguageEquivalents(biome: ByteMonSpec['biome']): LanguageEquivalents {
  if (biome === 'sql') {
    return {
      conceptLabel: 'Filter Rows Where Price > 50',
      takeaway: 'Every language loops and checks the same condition — SQL just does it declaratively on the database.',
      snippets: {
        python: 'vip = [r for r in orders if r["total"] > 50]',
        javascript: 'const vip = orders.filter(r => r.total > 50);',
        java: 'var vip = orders.stream().filter(r -> r.total > 50).toList();',
      },
    };
  }
  if (biome === 'python') {
    return {
      conceptLabel: 'Check Items One by One (Loop + If)',
      takeaway: 'The logic is identical in all 3 languages — only the punctuation changes.',
      snippets: {
        python: 'for item in items:\n    if item > 10:\n        print(item)',
        javascript: 'for (const item of items) {\n  if (item > 10) console.log(item);\n}',
        java: 'for (int item : items) {\n  if (item > 10) System.out.println(item);\n}',
      },
    };
  }
  if (biome === 'web') {
    return {
      conceptLabel: 'Fetch JSON Data from an API',
      takeaway: 'Ask a server waiter, wait for the reply, and read the structured data.',
      snippets: {
        python: 'data = requests.get("/api/users").json()',
        javascript: 'const data = await fetch("/api/users").then(r => r.json());',
        java: 'var body = httpClient.send(req, BodyHandlers.ofString()).body();',
      },
    };
  }
  if (biome === 'java') {
    return {
      conceptLabel: 'Create a Reusable Blueprint (Class)',
      takeaway: 'Define a cookie cutter once, then stamp out as many objects as you need.',
      snippets: {
        python: 'class User:\n    def __init__(self, name):\n        self.name = name',
        javascript: 'class User {\n  constructor(name) { this.name = name; }\n}',
        java: 'record User(String name) {}',
      },
    };
  }
  return {
    conceptLabel: 'Return Clean Structured JSON for AI',
    takeaway: 'Give AI a strict fill-in-the-blank shape so your app never crashes on rambling text.',
    snippets: {
      python: 'result = {"answer": doc_text, "source": "faq.pdf"}',
      javascript: 'const result = { answer: docText, source: "faq.pdf" };',
      java: 'record Reply(String answer, String source) {}',
    },
  };
}

export function buildMentorWalkthrough(spec: ByteMonSpec): string {
  const sol = spec.codeChallenge.sampleSolution.trim();
  const lines = sol.split('\n').filter(Boolean);
  return `Step 1: Start with the core keyword (${(lines[0] ?? sol).slice(0, 38)}). Step 2: Keep your exact goal in mind — ${spec.codeChallenge.hint}`;
}

export interface AssetPromptEntry {
  id: string;
  title: string;
  category: 'biome' | 'boss';
  imagePrompt: string;
  videoBeatPrompt?: string;
}

export const ASSET_PROMPT_PACK: AssetPromptEntry[] = [
  {
    id: 'sql',
    title: 'SQL & DBMS Caverns (biome_sql.webp)',
    category: 'biome',
    imagePrompt:
      'Underground crystal cavern of glowing indigo and cyan translucent database monoliths, beveled obsidian pathways, floating holographic relational table rings above a central portal',
  },
  {
    id: 'python',
    title: 'Python Peaks (biome_python.webp)',
    category: 'biome',
    imagePrompt:
      'High-altitude twilight mountain peaks with sleek emerald-green and warm gold neon logic spires, smooth beveled bridges carrying glowing golden energy streams, luminous fireflies',
  },
  {
    id: 'web',
    title: 'Web Stack Harbor (biome_web.webp)',
    category: 'biome',
    imagePrompt:
      'Futuristic midnight coastal harbor with glowing electric-blue and coral-orange lighthouse tower, rounded pier walkways over dark glassy water, floating neon wireframe window frames',
  },
  {
    id: 'java',
    title: 'Systems Citadel (biome_java.webp)',
    category: 'biome',
    imagePrompt:
      'Monumental obsidian fortress courtyard with smooth beveled stone arches, glowing amber-orange and molten-gold memory gates, stacked translucent cubic glass vaults glowing inside',
  },
  {
    id: 'ai',
    title: 'AI Engineer Apex (biome_ai.webp)',
    category: 'biome',
    imagePrompt:
      'Floating dark obsidian coliseum suspended in deep violet void, ringed by crimson-and-magenta glowing neural obelisks connected by luminous vector laser threads',
  },
  {
    id: 'indexlord',
    title: 'N-Plus-Hydra (boss_sql.webp · intro_sql.mp4)',
    category: 'boss',
    imagePrompt:
      'Three-headed obsidian crystal hydra representing a database query meltdown, smooth beveled armor plates, glowing cyan and electric-indigo core veins, orbiting glowing cylinder locks',
    videoBeatPrompt:
      '0.0s–1.5s: Rapid dolly through cyan data archway. 1.5s–3.5s: Three-headed crystal hydra erupts flaring cyan lightning rings & spiraling query shards. 3.5s–5.0s: Fierce close-up idle loop.',
  },
  {
    id: 'asynchydra',
    title: 'RaceViper (boss_python.webp · intro_python.mp4)',
    category: 'boss',
    imagePrompt:
      'Twin-tailed emerald and matte-black cyber-serpent coiled around a glowing golden clockwork core representing an async race condition, electric-gold energy arcs between split tails',
    videoBeatPrompt:
      '0.0s–1.5s: Twin golden light streams race up emerald spire. 1.5s–3.5s: Shockwave materializes twin-tailed serpent snapping forward. 3.5s–5.0s: Orbital battle idle loop.',
  },
  {
    id: 'eventweaver',
    title: 'Corsair Kraken (boss_web.webp · intro_web.mp4)',
    category: 'boss',
    imagePrompt:
      'Mechanical deep-sea kraken with matte-navy armor and glossy dome head, glowing coral-red shield barriers and electric-cyan tentacles holding broken holographic bridge links',
    videoBeatPrompt:
      '0.0s–1.5s: Lighthouse beam sweeps midnight harbor. 1.5s–3.5s: Navy-and-cyan tentacles erupt shattering coral barrier rings. 3.5s–5.0s: Low-angle floating idle loop.',
  },
  {
    id: 'jvmwarden',
    title: 'HeapGolem (boss_java.webp · intro_java.mp4)',
    category: 'boss',
    imagePrompt:
      'Heavy obsidian fortress golem overflowing with glowing amber-orange energy cubes representing a memory leak, rounded beveled shoulders, molten-gold core furnace in chest',
    videoBeatPrompt:
      '0.0s–1.5s: Camera shakes from heavy footsteps at molten gate. 1.5s–3.5s: Golem slams fists unleashing frozen orange energy cubes. 3.5s–5.0s: Heroic low-angle idle loop.',
  },
  {
    id: 'autoslop',
    title: 'Hallucinatron Prime (boss_ai.webp · intro_ai.mp4)',
    category: 'boss',
    imagePrompt:
      'Obsidian cyber-dragon sovereign with glowing crimson-red and electric-violet neural wings, floating fractured prism halo behind horned head, corrupted magenta energy rings',
    videoBeatPrompt:
      '0.0s–1.5s: Rapid upward orbit around crimson neural obelisks. 1.5s–3.5s: Dragon unfolds blazing red wings unleashing crimson shockwave ring. 3.5s–5.0s: Menacing prism halo idle loop.',
  },
];
