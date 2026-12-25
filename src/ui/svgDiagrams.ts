import type { ByteMonSpec, LabelChallenge } from '../types';
import { resolvePortraitUrl } from '../config/assetConfig';

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates a crisp stylized SVG portrait fallback for any ByteMon
 * (or returns an <img> using ASSET_CONFIG when an offline Nano Banana portrait is wired).
 */
export function renderByteMonPortrait(spec: ByteMonSpec, sizePx = 88): string {
  const url = resolvePortraitUrl(spec.id);
  if (url) {
    return `<img src="${escapeHtml(url)}" alt="${escapeHtml(spec.name)}" width="${sizePx}" height="${sizePx}" class="bm-portrait-img" referrerpolicy="no-referrer" />`;
  }
  const p = escapeHtml(spec.primaryColor);
  const s = escapeHtml(spec.secondaryColor);
  const a = escapeHtml(spec.accentColor);
  return `
    <svg width="${sizePx}" height="${sizePx}" viewBox="0 0 96 96" aria-hidden="true" class="bm-portrait-svg">
      <defs>
        <radialGradient id="g-${escapeHtml(spec.id)}" cx="50%" cy="40%" r="55%">
          <stop offset="0%" stop-color="${p}" stop-opacity="0.35"/>
          <stop offset="100%" stop-color="#0b1120" stop-opacity="0.95"/>
        </radialGradient>
      </defs>
      <rect width="96" height="96" rx="14" fill="url(#g-${escapeHtml(spec.id)})" stroke="${p}" stroke-opacity="0.45" stroke-width="2"/>
      <ellipse cx="48" cy="52" rx="33" ry="11" fill="none" stroke="${a}" stroke-width="2.5" stroke-opacity="0.7" transform="rotate(-18 48 52)"/>
      <polygon points="48,16 70,34 64,66 32,66 26,34" fill="${s}" stroke="${p}" stroke-width="2.5"/>
      <polygon points="48,26 60,40 54,58 42,58 36,40" fill="#0f172a" stroke="${a}" stroke-width="1.5"/>
      <rect x="37" y="39" width="8" height="4" rx="2" fill="${a}"/>
      <rect x="51" y="39" width="8" height="4" rx="2" fill="${a}"/>
      <polygon points="48,46 53,53 48,59 43,53" fill="${p}"/>
      <circle cx="48" cy="76" r="3" fill="${a}"/>
    </svg>
  `;
}

/**
 * Generates clean schematic background SVG graphics for Visual Label Match battles.
 */
export function renderDiagramBackdrop(ch: LabelChallenge): string {
  switch (ch.diagramType) {
    case 'er':
      return `
        <svg viewBox="0 0 600 220" class="diagram-svg" aria-hidden="true">
          <rect x="20" y="34" width="160" height="146" rx="10" fill="#0f172a" stroke="#22d3ee" stroke-width="2"/>
          <rect x="20" y="34" width="160" height="32" rx="10" fill="#164e63"/>
          <text x="100" y="55" text-anchor="middle" fill="#e0f7ff" font-size="13" font-weight="700">students</text>
          <text x="34" y="88" fill="#67e8f9" font-size="12">• id (INT)</text>
          <text x="34" y="112" fill="#cbd5e1" font-size="12">• name</text>
          <text x="34" y="136" fill="#cbd5e1" font-size="12">• email</text>

          <rect x="220" y="34" width="160" height="146" rx="10" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
          <rect x="220" y="34" width="160" height="32" rx="10" fill="#0c4a6e"/>
          <text x="300" y="55" text-anchor="middle" fill="#e0f7ff" font-size="13" font-weight="700">enrollments</text>
          <text x="234" y="88" fill="#cbd5e1" font-size="12">• id (INT)</text>
          <text x="234" y="112" fill="#fde047" font-size="12">• student_id</text>
          <text x="234" y="136" fill="#cbd5e1" font-size="12">• score</text>

          <rect x="420" y="34" width="160" height="146" rx="10" fill="#0f172a" stroke="#22d3ee" stroke-width="2"/>
          <rect x="420" y="34" width="160" height="32" rx="10" fill="#164e63"/>
          <text x="500" y="55" text-anchor="middle" fill="#e0f7ff" font-size="13" font-weight="700">courses</text>
          <text x="434" y="88" fill="#67e8f9" font-size="12">• id (INT)</text>
          <text x="434" y="112" fill="#cbd5e1" font-size="12">• title</text>
          <path d="M180 86 L220 112" stroke="#fde047" stroke-width="2.5" stroke-dasharray="5 4"/>
          <path d="M380 112 L420 86" stroke="#22d3ee" stroke-width="2.5" stroke-dasharray="5 4"/>
        </svg>`;
    case 'rag':
    case 'sql-order':
    case 'http':
      return `
        <svg viewBox="0 0 600 180" class="diagram-svg" aria-hidden="true">
          <defs>
            <linearGradient id="pipe" gradientUnits="userSpaceOnUse" x1="56" x2="544" y1="48" y2="48">
              <stop offset="0%" stop-color="#22d3ee"/>
              <stop offset="50%" stop-color="#818cf8"/>
              <stop offset="100%" stop-color="#ec4899"/>
            </linearGradient>
          </defs>
          <line x1="56" y1="48" x2="544" y2="48" stroke="url(#pipe)" stroke-width="5" stroke-linecap="round"/>
          ${[68, 162, 256, 350, 444, 534]
            .slice(0, ch.slots.length === 4 ? 4 : 6)
            .map((cx, i) => {
              const x = ch.slots.length === 4 ? [96, 234, 372, 504][i] : cx;
              return `<line x1="${x}" y1="68" x2="${x}" y2="96" stroke="#64748b" stroke-width="2" stroke-dasharray="4 3"/><circle cx="${x}" cy="48" r="18" fill="#0f172a" stroke="#a5b4fc" stroke-width="3"/><text x="${x}" y="53" text-anchor="middle" fill="#f8fafc" font-size="13" font-weight="700">${i + 1}</text>`;
            })
            .join('')}
        </svg>`;
    case 'box-model':
      return `
        <svg viewBox="0 0 600 220" class="diagram-svg" aria-hidden="true">
          <rect x="60" y="16" width="480" height="188" rx="12" fill="rgba(245,158,11,0.12)" stroke="#f59e0b" stroke-width="2" stroke-dasharray="6 4"/>
          <rect x="115" y="42" width="370" height="136" rx="10" fill="rgba(251,113,133,0.16)" stroke="#fb7185" stroke-width="4"/>
          <rect x="175" y="68" width="250" height="84" rx="8" fill="rgba(56,189,248,0.16)" stroke="#38bdf8" stroke-width="2"/>
          <rect x="235" y="88" width="130" height="44" rx="6" fill="rgba(16,185,129,0.28)" stroke="#10b981" stroke-width="2"/>
        </svg>`;
    default:
      return `
        <svg viewBox="0 0 600 210" class="diagram-svg" aria-hidden="true">
          <rect x="40" y="24" width="235" height="72" rx="12" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
          <rect x="325" y="24" width="235" height="72" rx="12" fill="#0f172a" stroke="#a78bfa" stroke-width="2"/>
          <rect x="40" y="114" width="235" height="72" rx="12" fill="#0f172a" stroke="#f59e0b" stroke-width="2"/>
          <rect x="325" y="114" width="235" height="72" rx="12" fill="#0f172a" stroke="#10b981" stroke-width="2"/>
          <path d="M275 60 L325 60 M275 150 L325 150 M157 96 L157 114 M442 96 L442 114" stroke="#64748b" stroke-width="2.5" stroke-dasharray="4 4"/>
        </svg>`;
  }
}

export function createTitleLogoSvg(): string {
  return `
    <svg viewBox="0 0 610 120" class="title-logo-svg" role="img" aria-label="ByteMon Academy">
      <defs>
        <linearGradient id="bm-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#fde047"/>
          <stop offset="55%" stop-color="#38bdf8"/>
          <stop offset="100%" stop-color="#a78bfa"/>
        </linearGradient>
      </defs>
      <circle cx="58" cy="60" r="42" fill="#0f172a" stroke="#38bdf8" stroke-width="4"/>
      <path d="M16 60 H100" stroke="#38bdf8" stroke-width="4"/>
      <path d="M16 60 A42 42 0 0 1 100 60 Z" fill="#0ea5e9" fill-opacity="0.32"/>
      <circle cx="58" cy="60" r="14" fill="#0f172a" stroke="#fde047" stroke-width="4"/>
      <circle cx="58" cy="60" r="5" fill="#fde047"/>
      <text x="122" y="64" font-family="'Google Sans', 'Segoe UI', sans-serif" font-weight="800" font-size="52" fill="#f8fafc" letter-spacing="-1">Byte<tspan fill="url(#bm-gold)">Mon</tspan></text>
      <text x="124" y="96" font-family="'Google Sans', 'Segoe UI', sans-serif" font-weight="700" font-size="18" fill="#93c5fd" letter-spacing="3.2">ACADEMY · AI ENGINEER QUEST</text>
    </svg>
  `;
}
