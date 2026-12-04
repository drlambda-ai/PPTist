// Generates the template library: 14 palette families x 10 decoration motifs = 140 styles, each a full PPTist AI
// template (the page contract useAIPPT fills: cover, contents 2-6 items, transition, content 1-4 items, end).
// Deterministic, no model calls. Every template is validated (contrast, bounds, overlaps, contract) before it is
// written; a failing one is reported and skipped.
//
//   node tools/templates/generate.mjs            -> public/mocks/gen/<id>.json + public/mocks/gen/index.json
//   node tools/templates/generate.mjs --check    -> validate only
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildFeaturedTemplates } from './build_featured.mjs'

const W = 1000, H = 562.5
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '../../public/mocks/gen')

// ---- styles -------------------------------------------------------------------------------------------------------
const PALETTES = [ // bg, surface (cards), primary, accent, text, muted, dark, mood, category
  { name: 'Violet', bg: '#ffffff', surface: '#f5f3ff', primary: '#7c3aed', accent: '#f59e0b', text: '#1f1b2e', muted: '#5b5670', dark: false, mood: 'creative', category: 'creative' },
  { name: 'Ocean', bg: '#f8fafc', surface: '#e0f2fe', primary: '#0369a1', accent: '#14b8a6', text: '#0f172a', muted: '#475569', dark: false, mood: 'executive', category: 'executive' },
  { name: 'Forest', bg: '#fbfaf5', surface: '#ecfccb', primary: '#3f6212', accent: '#ca8a04', text: '#1c1917', muted: '#57534e', dark: false, mood: 'editorial', category: 'editorial' },
  { name: 'Coral', bg: '#fffaf7', surface: '#ffe4dc', primary: '#c2410c', accent: '#0e7490', text: '#2b1d16', muted: '#6b5146', dark: false, mood: 'creative', category: 'creative' },
  { name: 'Slate', bg: '#ffffff', surface: '#f1f5f9', primary: '#1e293b', accent: '#e11d48', text: '#0f172a', muted: '#475569', dark: false, mood: 'minimal', category: 'minimal' },
  { name: 'Rose', bg: '#fff7f9', surface: '#ffe4ec', primary: '#be185d', accent: '#7c3aed', text: '#2a1520', muted: '#6b4a57', dark: false, mood: 'creative', category: 'creative' },
  { name: 'Sand', bg: '#faf7f0', surface: '#efe6d2', primary: '#92400e', accent: '#065f46', text: '#292114', muted: '#5f533c', dark: false, mood: 'editorial', category: 'editorial' },
  { name: 'Midnight', bg: '#0f172a', surface: '#1e293b', primary: '#38bdf8', accent: '#f472b6', text: '#f8fafc', muted: '#cbd5e1', dark: true, mood: 'dark', category: 'dark' },
  { name: 'Graphite', bg: '#18181b', surface: '#27272a', primary: '#a3e635', accent: '#fb923c', text: '#fafafa', muted: '#d4d4d8', dark: true, mood: 'dark', category: 'dark' },
  { name: 'Emerald Night', bg: '#052e2b', surface: '#0b3f3a', primary: '#34d399', accent: '#fbbf24', text: '#ecfdf5', muted: '#a7f3d0', dark: true, mood: 'dark', category: 'dark' },
  { name: 'Executive Navy', bg: '#102a43', surface: '#1b3a57', primary: '#38bdf8', accent: '#f59e0b', extraAccents: ['#34d399'], text: '#f8fafc', muted: '#cbd5e1', dark: true, mood: 'executive', category: 'executive', fonts: ['Inter', 'Inter'] },
  { name: 'Academic White', bg: '#ffffff', surface: '#f1f5f9', primary: '#1e3a5f', accent: '#8c1515', extraAccents: ['#64748b'], text: '#1e293b', muted: '#475569', dark: false, mood: 'academic', category: 'academic', fonts: ['Merriweather', 'SourceSansPro'] },
  { name: 'Consulting Minimal', bg: '#f8fafc', surface: '#eef2f6', primary: '#003a70', accent: '#0f6b6e', extraAccents: ['#475569'], text: '#0f172a', muted: '#475569', dark: false, mood: 'minimal', category: 'minimal', fonts: ['Inter', 'Inter'] },
  { name: 'Bento Obsidian', bg: '#0b0d12', surface: '#161a24', primary: '#818cf8', accent: '#22d3ee', extraAccents: ['#34d399'], text: '#f8fafc', muted: '#cbd5e1', dark: true, mood: 'dark', category: 'dark', fonts: ['Inter', 'Inter'] },
]
const MOTIFS = ['sidebar', 'topband', 'corner', 'circles', 'frame', 'diagonal', 'underline', 'dots', 'split', 'minimal']
const FONTS = [ // heading, body: only fonts PPTist loads (src/configs/font.ts)
  ['Montserrat', 'OpenSans'], ['Merriweather', 'SourceSansPro'], ['Inter', 'Inter'], ['SourceSerif4', 'Inter'],
  ['Literata', 'Roboto'], ['DeYiHei', 'MiSans'], ['AlibabaPuHuiTi', 'AlibabaPuHuiTi'], ['SourceHanSerif', 'SourceHanSans'],
  ['YousheTitleBlack', 'MiSans'], ['Roboto', 'Roboto'],
]
const MOTIF_NAMES = { sidebar: 'Band', topband: 'Header', corner: 'Arc', circles: 'Orbit', frame: 'Frame', diagonal: 'Wedge', underline: 'Accent', dots: 'Grid', split: 'Split', minimal: 'Line' }

export const styles = () => PALETTES.flatMap((p, i) => MOTIFS.map((m, j) => ({
  id: `gen_${String(i * 10 + j + 1).padStart(3, '0')}`,
  name: `${p.name} ${MOTIF_NAMES[m]}`,
  palette: p, motif: m, fonts: p.fonts || FONTS[(i + j) % FONTS.length],
})))

// ---- elements -----------------------------------------------------------------------------------------------------
let seq = 0
const id = () => `g${(seq++).toString(36).padStart(6, '0')}`
const RECT = 'M 0 0 L 200 0 L 200 200 L 0 200 Z'
const CIRCLE = 'M 100 0 A 50 50 0 1 1 100 200 A 50 50 0 1 1 100 0 Z'
const TRI = 'M 0 200 L 200 0 L 200 200 Z'
const roundedPath = (w, h, r) => {
  const rad = Math.min(r, w / 2, h / 2)
  return `M ${rad} 0 L ${w - rad} 0 Q ${w} 0 ${w} ${rad} L ${w} ${h - rad} Q ${w} ${h} ${w - rad} ${h} L ${rad} ${h} Q 0 ${h} 0 ${h - rad} L 0 ${rad} Q 0 0 ${rad} 0 Z`
}
const shape = (left, top, width, height, fill, pathD = RECT, opacity, name) =>
  ({ type: 'shape', id: id(), left, top, width, height, viewBox: [200, 200], path: pathD, fill, fixedRatio: false, rotate: 0, lock: true, ...(opacity !== undefined ? { opacity } : {}), ...(name ? { name } : {}) })
const rshape = (left, top, width, height, radius, fill, opacity, name) =>
  ({ type: 'shape', id: id(), left, top, width, height, viewBox: [width, height], path: roundedPath(width, height, radius), fill, fixedRatio: false, rotate: 0, lock: true, ...(opacity !== undefined ? { opacity } : {}), ...(name ? { name } : {}) })
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const text = (textType, left, top, width, height, value, { size, color, font, bold, align = 'left', inset, wordSpace, name }) => ({
  type: 'text', id: id(), left, top, width, height, rotate: 0, vertical: false, lineHeight: 1.2,
  defaultFontName: font, defaultColor: color,
  ...(textType ? { textType } : {}),
  ...(inset ? { inset } : {}),
  ...(wordSpace ? { wordSpace } : {}),
  ...(name ? { name } : {}),
  content: `<p style="text-align: ${align};"><span style="font-size: ${size}px; color: ${color}; font-family: ${font};">${bold ? `<strong>${esc(value)}</strong>` : esc(value)}</span></p>`,
})

const EYEBROW_LABEL = {
  executive: 'EXECUTIVE',
  academic: 'ACADEMIC',
  editorial: 'EDITORIAL',
  creative: 'CREATIVE',
  minimal: 'MINIMAL',
  dark: 'KEYNOTE',
}

// cover-specific vector visual accents: rich studio-grade geometry kept strictly outside the cover title/subtitle area
const coverDecor = st => {
  const { primary, accent, surface, bg } = st.palette
  switch (st.motif) {
    case 'sidebar': return [
      shape(0, 0, 290, H, primary),
      shape(0, 0, 92, H, bg, RECT, 0.1),
      shape(284, 0, 6, H, accent),
      // Frosted preview card inside the sidebar band with 3 metric/accent bars
      rshape(36, 128, 214, 306, 14, bg, 0.16),
      rshape(56, 154, 72, 10, 5, accent, 0.95),
      shape(56, 180, 174, 2, bg, RECT, 0.28),
      // Bar 1
      rshape(56, 206, 174, 10, 5, bg, 0.22),
      rshape(56, 206, 134, 10, 5, bg, 0.78),
      rshape(56, 224, 76, 5, 2.5, bg, 0.38),
      // Bar 2
      rshape(56, 260, 174, 10, 5, bg, 0.22),
      rshape(56, 260, 98, 10, 5, accent, 0.92),
      rshape(56, 278, 60, 5, 2.5, bg, 0.38),
      // Bar 3
      rshape(56, 314, 174, 10, 5, bg, 0.22),
      rshape(56, 314, 152, 10, 5, bg, 0.72),
      rshape(56, 332, 92, 5, 2.5, bg, 0.38),
      // Card footer indicator dots
      shape(56, 392, 8, 8, accent, CIRCLE, 0.95),
      shape(72, 392, 8, 8, bg, CIRCLE, 0.45),
      shape(88, 392, 8, 8, bg, CIRCLE, 0.3),
      // Right-canvas crisp footer metadata hairline
      shape(342, 496, 598, 2, surface),
      shape(342, 496, 76, 2, primary),
      shape(908, 493, 8, 8, accent, CIRCLE, 0.9),
      shape(924, 493, 8, 8, primary, CIRCLE, 0.45),
    ]
    case 'topband': return [
      shape(0, 0, W, 178, primary),
      shape(0, 172, W, 6, accent),
      shape(785, -104, 272, 272, bg, CIRCLE, 0.1),
      // Top-left minimal chrome dots
      shape(70, 34, 8, 8, accent, CIRCLE, 0.95),
      shape(86, 34, 8, 8, bg, CIRCLE, 0.5),
      shape(102, 34, 8, 8, bg, CIRCLE, 0.3),
      // Top-right translucent metric preview card inside header
      rshape(640, 36, 296, 104, 12, bg, 0.16),
      rshape(662, 56, 84, 8, 4, accent, 0.95),
      rshape(662, 74, 124, 6, 3, bg, 0.48),
      rshape(662, 90, 96, 6, 3, bg, 0.3),
      // 3 mini vertical chart columns
      rshape(838, 84, 18, 38, 4, bg, 0.52),
      rshape(864, 64, 18, 58, 4, accent, 0.92),
      rshape(890, 74, 18, 48, 4, bg, 0.78),
      // Crisp footer metadata rule
      shape(70, 502, 866, 2, surface),
      shape(70, 502, 88, 2, accent),
    ]
    case 'corner': return [
      // Layered concentric top-right arcs/orbs
      shape(624, -176, 468, 468, surface, CIRCLE, 0.8),
      shape(696, -138, 364, 364, primary, CIRCLE),
      shape(756, -78, 244, 244, bg, CIRCLE, 0.16),
      shape(642, 224, 68, 68, accent, CIRCLE, 0.92),
      // Subtle lower-right companion orb
      shape(816, 336, 146, 146, surface, CIRCLE, 0.8),
      shape(862, 382, 54, 54, primary, CIRCLE, 0.22),
      shape(880, 400, 18, 18, accent, CIRCLE, 0.9),
      // Bottom-left accent corner arc
      shape(-54, H - 54, 108, 108, accent, CIRCLE, 0.85),
      // Bottom metadata rule
      shape(64, 502, 496, 2, surface),
      shape(64, 502, 68, 2, primary),
    ]
    case 'circles': return [
      // Concentric orbital rings on right
      shape(620, 82, 334, 334, surface, CIRCLE),
      shape(660, 122, 254, 254, bg, CIRCLE),
      shape(684, 146, 206, 206, surface, CIRCLE, 0.72),
      shape(716, 178, 142, 142, primary, CIRCLE, 0.14),
      // Primary & accent orbital spheres
      shape(790, 52, 134, 134, primary, CIRCLE, 0.95),
      shape(838, 100, 38, 38, bg, CIRCLE, 0.18),
      shape(636, 334, 92, 92, accent, CIRCLE, 0.92),
      shape(666, 364, 32, 32, bg, CIRCLE, 0.2),
      // Satellite nodes
      shape(920, 268, 22, 22, primary, CIRCLE, 0.55),
      shape(630, 146, 16, 16, accent, CIRCLE, 0.7),
      // Bottom metadata rule
      shape(64, 502, 480, 2, surface),
      shape(64, 502, 64, 2, accent),
    ]
    case 'frame': return [
      // Subtle outer hairline frame
      shape(22, 22, W - 44, 2, primary, RECT, 0.28),
      shape(22, H - 24, W - 44, 2, primary, RECT, 0.28),
      shape(22, 22, 2, H - 44, primary, RECT, 0.28),
      shape(W - 24, 22, 2, H - 44, primary, RECT, 0.28),
      // Crisp corner framing L-marks
      shape(20, 20, 40, 4, primary), shape(20, 20, 4, 40, primary),
      shape(W - 60, 20, 40, 4, primary), shape(W - 24, 20, 4, 40, primary),
      shape(20, H - 24, 40, 4, primary), shape(20, H - 60, 4, 40, primary),
      shape(W - 60, H - 24, 40, 4, accent), shape(W - 24, H - 60, 4, 40, accent),
      // Structural right-side bento accent card
      rshape(624, 96, 314, 174, 14, surface),
      rshape(646, 118, 92, 10, 5, primary),
      rshape(646, 140, 148, 6, 3, primary, 0.25),
      rshape(646, 156, 112, 6, 3, primary, 0.16),
      // Mini bar accent inside top bento tile
      rshape(840, 204, 18, 44, 4, primary, 0.35),
      rshape(866, 184, 18, 64, 4, accent),
      rshape(892, 194, 18, 54, 4, primary),
      // Bottom-left bento highlight tile
      rshape(624, 286, 148, 178, 14, primary),
      shape(648, 310, 40, 40, accent, CIRCLE, 0.92),
      rshape(648, 376, 98, 8, 4, bg, 0.65),
      rshape(648, 394, 72, 6, 3, bg, 0.35),
      // Bottom-right bento surface tile
      rshape(790, 286, 148, 178, 14, surface),
      rshape(812, 312, 54, 10, 5, accent),
      rshape(812, 344, 104, 8, 4, primary, 0.32),
      rshape(812, 364, 84, 8, 4, primary, 0.22),
      rshape(812, 384, 96, 8, 4, primary, 0.16),
      // Left footer rule
      shape(64, 496, 504, 2, surface),
      shape(64, 496, 68, 2, primary),
    ]
    case 'diagonal': return [
      // Layered asymmetric diagonal wedges on right (kept strictly right of x=560)
      shape(W - 440, 0, 440, H, surface, TRI),
      shape(W - 392, 0, 392, H, primary, TRI),
      shape(W - 196, H - 252, 196, 252, accent, TRI, 0.92),
      // Clean translucent architectural accents strictly inside the primary wedge
      rshape(846, 274, 118, 10, 5, bg, 0.24),
      rshape(874, 296, 90, 8, 4, bg, 0.16),
      shape(908, 174, 46, 46, bg, CIRCLE, 0.16),
      // Crisp footer metadata rule
      shape(64, 502, 446, 2, surface),
      shape(64, 502, 76, 2, primary),
    ]
    case 'underline': return [
      // Left vertical accent edge strip
      shape(0, 0, 14, H, primary),
      shape(0, 0, 14, 148, accent),
      // Right asymmetric editorial accent card
      rshape(648, 92, 292, 378, 16, surface),
      rshape(672, 116, 244, 132, 10, primary),
      shape(838, 132, 62, 62, bg, CIRCLE, 0.16),
      rshape(692, 206, 78, 8, 4, accent, 0.95),
      rshape(692, 222, 126, 5, 2.5, bg, 0.42),
      // 3 structured metric rows in lower card
      shape(672, 282, 12, 12, accent, CIRCLE),
      rshape(696, 283, 180, 10, 5, primary, 0.35),
      rshape(696, 301, 116, 6, 3, primary, 0.18),
      shape(672, 340, 12, 12, primary, CIRCLE),
      rshape(696, 341, 146, 10, 5, primary, 0.35),
      rshape(696, 359, 98, 6, 3, primary, 0.18),
      shape(672, 398, 12, 12, accent, CIRCLE),
      rshape(696, 399, 204, 10, 5, primary, 0.35),
      rshape(696, 417, 132, 6, 3, primary, 0.18),
      // Crisp footer metadata rule
      shape(64, 502, 520, 2, surface),
      shape(64, 502, 72, 2, primary),
    ]
    case 'dots': return [
      // Top-right 5x5 dot grid matrix
      ...Array.from({ length: 25 }, (_, k) =>
        shape(792 + (k % 5) * 28, 34 + Math.floor(k / 5) * 28, 8, 8, k % 4 ? primary : accent, CIRCLE, k % 3 ? 0.7 : 0.95)
      ),
      // Right structural bento accent card with corner marks
      rshape(624, 126, 312, 336, 16, surface),
      shape(616, 118, 28, 4, primary), shape(616, 118, 4, 28, primary),
      shape(916, 466, 28, 4, accent), shape(940, 442, 4, 28, accent),
      // 2x2 mini grid tiles inside card
      rshape(648, 150, 124, 104, 10, bg),
      rshape(664, 168, 44, 8, 4, primary),
      rshape(664, 186, 86, 6, 3, primary, 0.25),
      rshape(664, 200, 66, 6, 3, primary, 0.16),
      rshape(788, 150, 124, 104, 10, primary),
      shape(806, 168, 28, 28, accent, CIRCLE, 0.92),
      rshape(806, 212, 76, 7, 3.5, bg, 0.65),
      // Bottom metric strip inside card
      rshape(648, 274, 264, 164, 10, bg),
      rshape(668, 298, 224, 10, 5, surface),
      rshape(668, 298, 164, 10, 5, primary),
      rshape(668, 334, 224, 10, 5, surface),
      rshape(668, 334, 118, 10, 5, accent),
      rshape(668, 370, 224, 10, 5, surface),
      rshape(668, 370, 192, 10, 5, primary, 0.72),
      // Footer metadata rule
      shape(64, 502, 504, 2, surface),
      shape(64, 502, 64, 2, primary),
      shape(136, 499, 8, 8, accent, CIRCLE),
    ]
    case 'split': return [
      // Right surface split panel + center divider
      shape(W / 2, 0, W / 2, H, surface),
      shape(W / 2, 0, 8, H, primary),
      shape(W / 2, 146, 8, 92, accent),
      // Modern layered preview card in right half
      rshape(564, 102, 372, 358, 16, bg),
      rshape(590, 130, 112, 12, 6, primary),
      rshape(842, 130, 68, 12, 6, accent),
      shape(590, 164, 320, 2, surface),
      // 3 metric progress rows
      shape(590, 194, 14, 14, primary, CIRCLE),
      rshape(616, 195, 294, 12, 6, surface),
      rshape(616, 195, 212, 12, 6, primary),
      rshape(616, 216, 134, 6, 3, surface),
      shape(590, 252, 14, 14, accent, CIRCLE),
      rshape(616, 253, 294, 12, 6, surface),
      rshape(616, 253, 158, 12, 6, accent),
      rshape(616, 274, 98, 6, 3, surface),
      shape(590, 310, 14, 14, primary, CIRCLE),
      rshape(616, 311, 294, 12, 6, surface),
      rshape(616, 311, 252, 12, 6, primary, 0.75),
      rshape(616, 332, 166, 6, 3, surface),
      // Bottom twin KPI tiles
      rshape(590, 378, 150, 56, 8, surface),
      rshape(608, 396, 64, 8, 4, primary),
      rshape(608, 412, 96, 6, 3, primary, 0.3),
      rshape(760, 378, 150, 56, 8, surface),
      rshape(778, 396, 56, 8, 4, accent),
      rshape(778, 412, 88, 6, 3, primary, 0.3),
      // Left footer rule
      shape(54, 502, 410, 2, surface),
      shape(54, 502, 60, 2, primary),
    ]
    case 'minimal': return [
      // Top Swiss hairline + anchor
      shape(64, 42, W - 128, 2, surface),
      shape(64, 42, 74, 2, primary),
      // Vertical architectural divider
      shape(672, 92, 2, 378, surface),
      // Clean asymmetric right accent block
      rshape(704, 114, 232, 334, 12, surface),
      rshape(704, 114, 232, 10, 5, primary),
      rshape(732, 152, 36, 36, 8, accent),
      rshape(732, 212, 168, 8, 4, primary, 0.55),
      rshape(732, 232, 132, 6, 3, primary, 0.28),
      rshape(732, 248, 152, 6, 3, primary, 0.18),
      shape(844, 344, 68, 68, primary, CIRCLE, 0.16),
      shape(867, 367, 22, 22, accent, CIRCLE, 0.92),
      // Bottom metadata rule
      shape(64, H - 52, W - 128, 2, primary),
      shape(W - 144, H - 52, 80, 2, accent),
    ]
  }
  return []
}

// decoration per motif: behind the text (first in the element list); `kind` lets covers be bolder than content pages
const decor = (st, kind) => {
  if (kind === 'cover') return coverDecor(st)
  const { primary, accent, surface } = st.palette, big = kind === 'end' || kind === 'transition'
  switch (st.motif) {
    case 'sidebar': return [shape(0, 0, big ? 300 : 24, H, primary)]
    case 'topband': return big ? [shape(0, 0, W, 190, primary)] : [shape(0, 0, W, 16, primary)]
    case 'corner': return [shape(W - (big ? 330 : 140), -(big ? 165 : 70), big ? 330 : 140, big ? 330 : 140, primary, CIRCLE), shape(-60, H - 60, 120, 120, accent, CIRCLE, 0.85)]
    case 'circles': return big
      ? [shape(640, 110, 300, 300, surface, CIRCLE), shape(760, 60, 140, 140, primary, CIRCLE, 0.9), shape(700, 360, 90, 90, accent, CIRCLE, 0.9)]
      : [shape(W - 90, 20, 50, 50, primary, CIRCLE, 0.9), shape(W - 55, 55, 26, 26, accent, CIRCLE)]
    case 'frame': return [shape(20, 20, W - 40, 4, primary), shape(20, H - 24, W - 40, 4, primary), shape(20, 20, 4, H - 40, primary), shape(W - 24, 20, 4, H - 40, primary)]
    case 'diagonal': return big ? [shape(W - 420, 0, 420, H, primary, TRI)] : [shape(W - 160, H - 90, 160, 90, primary, TRI)]
    case 'underline': return [] // drawn under the title by the page builders
    case 'dots': return Array.from({ length: big ? 25 : 9 }, (_, k) => shape(W - (big ? 200 : 110) + (k % (big ? 5 : 3)) * 30, 30 + Math.floor(k / (big ? 5 : 3)) * 30, 8, 8, k % 4 ? primary : accent, CIRCLE))
    case 'split': return big ? [shape(W / 2, 0, W / 2, H, surface), shape(W / 2, 0, 10, H, primary)] : [shape(0, 0, 10, H, primary)]
    case 'minimal': return [shape(60, H - 50, W - 120, 2, primary)]
  }
  return []
}

// where text may go on this style's page (decorations kept clear)
const area = (st, kind) => {
  if (kind === 'cover') {
    if (st.motif === 'sidebar') return { x: 332, y: 60, w: 608, h: H - 120 }
    if (st.motif === 'topband') return { x: 60, y: 210, w: W - 120, h: H - 250 }
    if (st.motif === 'split') return { x: 44, y: 60, w: 432, h: H - 120 }
    if (st.motif === 'diagonal') return { x: 54, y: 60, w: 500, h: H - 120 }
    if (st.motif === 'circles' || st.motif === 'corner') return { x: 54, y: 60, w: 520, h: H - 120 }
    if (st.motif === 'frame' || st.motif === 'dots') return { x: 54, y: 60, w: 530, h: H - 120 }
    if (st.motif === 'underline') return { x: 54, y: 60, w: 550, h: H - 120 }
    return { x: 54, y: 60, w: 576, h: H - 120 }
  }
  const big = kind !== 'content' && kind !== 'contents'
  if (st.motif === 'sidebar') return big ? { x: 340, y: 60, w: W - 400, h: H - 120 } : { x: 70, y: 40, w: W - 120, h: H - 80 }
  if (st.motif === 'topband') return big ? { x: 60, y: 220, w: W - 120, h: H - 260 } : { x: 60, y: 46, w: W - 120, h: H - 86 }
  if (st.motif === 'split' && big) return { x: 50, y: 60, w: W / 2 - 70, h: H - 120 }
  if ((st.motif === 'diagonal' || st.motif === 'circles' || st.motif === 'corner') && big) return { x: 60, y: 60, w: 520, h: H - 120 }
  if (st.motif === 'dots' || st.motif === 'circles' || st.motif === 'corner') return { x: 60, y: 46, w: W - 260, h: H - 86 }
  return { x: 60, y: 50, w: W - 120, h: H - 100 }
}

// text colour on the cover/section area: dark themes and the top band need light text over primary-coloured blocks
const onBg = st => st.palette.text
const onFill = hex => {
  const cw = contrast('#ffffff', hex), cd = contrast('#0f172a', hex)
  if (cw >= 4.5 && cw >= cd) return '#ffffff'
  if (cd >= 4.5) return '#0f172a'
  return contrast('#ffffff', hex) >= contrast('#000000', hex) ? '#ffffff' : '#000000'
}

const page = (st, type, elements) => ({ id: id(), type, background: { type: 'solid', color: st.palette.bg }, elements })

const titleBlock = (st, a, value, size = 30) => {
  const [hf] = st.fonts, { text: tc, primary } = st.palette
  const out = [text('title', a.x, a.y, a.w, 56, value, { size, color: tc, font: hf, bold: true })]
  if (st.motif === 'underline') out.push(shape(a.x, a.y + 60, 90, 6, primary))
  return out
}

// ---- page builders ------------------------------------------------------------------------------------------------
const cover = (st, v) => {
  const a = area(st, 'cover'), [hf, bf] = st.fonts, { muted, primary, accent } = st.palette
  const top = st.motif === 'topband' ? (v ? 268 : 258) : (v ? 210 : 182)
  const eyebrowY = top - 44
  const pillX = a.x + 10
  const pillW = 136
  const pillH = 28
  const kicker = EYEBROW_LABEL[st.palette.category] || EYEBROW_LABEL[st.palette.mood] || 'KEYNOTE'
  const dividerY = top + 104
  const dividerW = st.motif === 'underline' ? 108 : 64
  return page(st, 'cover', [
    ...decor(st, 'cover'),
    // Eyebrow pill/kicker styled in palette accent with WCAG >= 4.5 text contrast
    rshape(pillX, eyebrowY, pillW, pillH, 14, accent, undefined, 'cover-eyebrow-bg'),
    text('', pillX, eyebrowY, pillW, pillH, kicker, { size: 12, color: onFill(accent), font: hf, bold: true, align: 'center', inset: [6, 8, 6, 8], wordSpace: 1.5, name: 'cover-eyebrow-text' }),
    // Main title (textType: 'title' preserved)
    text('title', a.x, top, a.w, 96, 'Presentation title', { size: a.w < 500 ? 38 : 44, color: onBg(st), font: hf, bold: true }),
    // Accent divider rule between title & subtitle
    rshape(pillX, dividerY, dividerW, st.motif === 'underline' ? 6 : 4, 3, st.motif === 'underline' ? primary : accent),
    ...(st.motif === 'underline' ? [rshape(pillX + dividerW + 8, dividerY, 24, 6, 3, accent)] : []),
    // Subtitle (textType: 'content' preserved for useAIPPT + buildNativeVectorDeck)
    text('content', a.x, dividerY + 20, a.w, 60, 'A one-line subtitle for this presentation', { size: 20, color: muted, font: bf }),
  ])
}

const contents = (st, n) => {
  const a = area(st, 'contents'), [hf, bf] = st.fonts, { text: tc, primary, bg, surface } = st.palette
  // no fixed "Contents" heading: it stayed English in a Chinese deck (the filler has no text for it); the numbered
  // list reads as the agenda on its own
  const rowH = Math.min(70, (a.h - 30) / n), y0 = a.y + Math.max(20, (a.h - rowH * n) / 2)
  const els = [...decor(st, 'contents')]
  for (let k = 0; k < n; k++) {
    const y = y0 + k * rowH
    els.push(shape(a.x, y + 6, 44, 44, primary, CIRCLE),
      text('itemNumber', a.x, y + 13, 44, 30, String(k + 1).padStart(2, '0'), { size: 16, color: bg === '#ffffff' || surface ? bg : '#ffffff', font: hf, bold: true, align: 'center' }),
      text('item', a.x + 64, y + 10, a.w - 64, 36, `Section ${k + 1}`, { size: 20, color: tc, font: bf }))
  }
  return page(st, 'contents', els)
}

const transition = st => {
  const a = area(st, 'transition'), [hf, bf] = st.fonts, { muted, primary } = st.palette
  return page(st, 'transition', [...decor(st, 'transition'),
    text('partNumber', a.x, a.y + 40, 200, 80, '01', { size: 64, color: primary, font: hf, bold: true }),
    text('title', a.x, a.y + 140, a.w, 70, 'Section title', { size: 38, color: onBg(st), font: hf, bold: true }),
    text('content', a.x, a.y + 220, a.w, 60, 'What this section covers', { size: 18, color: muted, font: bf }),
  ])
}

const content = (st, n) => {
  const a = area(st, 'content'), [hf, bf] = st.fonts, { text: tc, muted, surface, primary } = st.palette
  const els = [...decor(st, 'content'), ...titleBlock(st, a, 'Page title')]
  if (n === 1) {
    els.push(text('content', a.x, a.y + 100, a.w, a.h - 120, 'One paragraph of body text for this page.', { size: 20, color: tc, font: bf }))
    return page(st, 'content', els)
  }
  const gap = 24, cw = (a.w - gap * (n - 1)) / n, top = a.y + 100, ch = a.h - 110
  for (let k = 0; k < n; k++) {
    const x = a.x + k * (cw + gap)
    els.push(shape(x, top, cw, ch, surface), shape(x, top, cw, 6, primary),
      text('itemTitle', x + 16, top + 22, cw - 32, 40, `Point ${k + 1}`, { size: 20, color: tc, font: hf, bold: true }),
      text('item', x + 16, top + 70, cw - 32, ch - 90, 'A short explanation of this point.', { size: 15, color: muted, font: bf }))
  }
  return page(st, 'content', els)
}

const end = st => {
  const a = area(st, 'end'), [hf, bf] = st.fonts, { muted } = st.palette
  return page(st, 'end', [...decor(st, 'end'),
    text('', a.x, a.y + a.h / 2 - 70, a.w, 80, 'Thank you', { size: 48, color: onBg(st), font: hf, bold: true }),
    text('', a.x, a.y + a.h / 2 + 20, a.w, 40, 'Questions and discussion', { size: 20, color: muted, font: bf }),
  ])
}

export const build = st => ({
  title: st.name, width: W, height: H,
  theme: { themeColors: [st.palette.primary, st.palette.accent, ...(st.palette.extraAccents || [])], fontColor: st.palette.text, fontName: st.fonts[1], backgroundColor: st.palette.bg,
    shadow: { h: 3, v: 3, blur: 2, color: '#808080' }, outline: { width: 2, color: '#525252', style: 'solid' } },
  slides: [cover(st, 0), cover(st, 1), ...[2, 3, 4, 5, 6].map(n => contents(st, n)), transition(st), ...[1, 2, 3, 4].map(n => content(st, n)), end(st)],
})

// ---- validation ---------------------------------------------------------------------------------------------------
const lum = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
const inside = (e, s) => e.left + e.width / 2 >= s.left && e.left + e.width / 2 <= s.left + s.width && e.top + e.height / 2 >= s.top && e.top + e.height / 2 <= s.top + s.height
const colorOf = e => (e.content.match(/color: (#[0-9a-f]{6})/i) || [])[1] || e.defaultColor
const sizeOf = e => Number((e.content.match(/font-size: (\d+)px/) || [])[1] || 16)

export const validate = (st, tpl) => {
  const errs = []
  const items = (sl, t) => sl.elements.filter(e => e.textType === t).length
  const has = (type, test) => tpl.slides.some(sl => sl.type === type && test(sl))
  if (!has('cover', sl => items(sl, 'title') === 1 && items(sl, 'content') === 1)) errs.push('no cover with title + subtitle')
  for (const n of [2, 3, 4, 5, 6]) if (!has('contents', sl => items(sl, 'item') === n)) errs.push(`no contents page with ${n} items`)
  if (!has('transition', sl => items(sl, 'title') === 1 && items(sl, 'partNumber') === 1)) errs.push('no transition page')
  if (!has('content', sl => items(sl, 'title') === 1 && items(sl, 'content') === 1 && !items(sl, 'item'))) errs.push('no one-paragraph content page')
  for (const n of [2, 3, 4]) if (!has('content', sl => items(sl, 'item') === n && items(sl, 'itemTitle') === n)) errs.push(`no content page with ${n} items`)
  if (!tpl.slides.some(sl => sl.type === 'end')) errs.push('no end page')
  tpl.slides.forEach((sl, si) => {
    const texts = sl.elements.filter(e => e.type === 'text'), shapes = sl.elements.filter(e => e.type === 'shape')
    for (const e of sl.elements) {
      if (e.left < -1 || e.top < -1 || e.left + e.width > W + 1 || e.top + e.height > H + 1) {
        if (e.type === 'text') errs.push(`page ${si + 1}: text outside the slide`)
      }
    }
    for (const e of texts) {
      // the background behind a text: the top-most shape under its centre, else the slide
      const under = shapes.filter(s => !s.opacity && inside(e, s)).pop()
      const bg = under ? under.fill : sl.background.color
      const need = sizeOf(e) >= 24 ? 3 : 4.5
      const c = contrast(colorOf(e), bg)
      if (c < need) errs.push(`page ${si + 1}: "${e.content.replace(/<[^>]+>/g, '').slice(0, 30)}" contrast ${c.toFixed(1)} < ${need}`)
    }
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i], b = texts[j]
      const ov = Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top))
      if (ov > 0.15 * Math.min(a.width * a.height, b.width * b.height)) errs.push(`page ${si + 1}: text boxes overlap`)
    }
  })
  return [...new Set(errs)]
}

// ---- main ---------------------------------------------------------------------------------------------------------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check')
  const featured = buildFeaturedTemplates({ write: !check, outDir: OUT })
  const ok = [], bad = []
  for (const st of styles()) {
    seq = 0
    const tpl = build(st), errs = validate(st, tpl)
    if (errs.length) bad.push({ id: st.id, name: st.name, errs })
    else ok.push({ st, tpl })
  }
  if (!check) {
    fs.mkdirSync(OUT, { recursive: true })
    for (const { st, tpl } of ok) fs.writeFileSync(path.join(OUT, `${st.id}.json`), JSON.stringify(tpl))
    const generatedMeta = ok.map(({ st }) => ({
      id: st.id,
      name: st.name,
      motif: st.motif,
      palette: st.palette.name,
      fonts: st.fonts,
      dark: Boolean(st.palette.dark),
      mood: st.palette.mood,
      category: st.palette.category || st.palette.mood,
      colors: {
        bg: st.palette.bg,
        surface: st.palette.surface,
        primary: st.palette.primary,
        accent: st.palette.accent,
        text: st.palette.text,
      },
    }))
    fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify([...featured, ...generatedMeta]))
  }
  console.log(`${featured.length} featured + ${ok.length} generated = ${featured.length + ok.length} templates pass, ${bad.length} fail`)
  for (const b of bad) console.log(`- ${b.id} ${b.name}: ${b.errs.slice(0, 4).join('; ')}${b.errs.length > 4 ? ` (+${b.errs.length - 4})` : ''}`)
  process.exit(bad.length ? 1 : 0)
}
