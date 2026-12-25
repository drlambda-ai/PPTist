import tinycolor from 'tinycolor2'
import { nanoid } from 'nanoid'
import type {
  PPTChartElement,
  PPTElement,
  PPTImageElement,
  PPTShapeElement,
  PPTTableElement,
  PPTTextElement,
  Slide,
  SlideBackground,
  SlideTheme,
  SlideType,
  TableCell,
} from '@/types/slides'
import { fontSizesPx, stripHtmlTags } from '@/utils/plainText'
import { buildIconShape, type VectorIconKey } from '@/configs/icons'

export interface ThemeLayoutItem {
  id: string
  nameKey: string
  slide: Slide
}

export interface BuildThemeLayoutsOptions {
  t?: (key: string) => string
  viewportSize?: number
  viewportRatio?: number
}

export interface SlideOutlineItem {
  heading: string
  body: string
  bullets?: string[]
}

export interface SlideOutline {
  title: string
  subtitle?: string
  items: SlideOutlineItem[]
  imageSrc?: string
  references?: string[]
  watermarks?: PPTElement[]
}

export interface LayoutTokens {
  baseBackground: SlideBackground
  bgHex: string
  isDark: boolean
  primary: string
  secondary: string
  palette: string[]
  surfaceColor: string
  altSurfaceColor: string
  visualBg: string
  borderColor: string
  textOnBg: string
  textOnCard: string
  textOnAltSurface: string
  mutedOnBg: string
  mutedOnCard: string
  accentOnBg: string
  accentOnCard: string
  secondaryOnCard: string
  badgeFill: string
  badgeText: string
  secondaryBadgeFill: string
  secondaryBadgeText: string
  visualText: string
  fontName: string
  fontStyle: string
}

export const REMIXABLE_LAYOUT_IDS = [
  'title-content',
  'two-columns',
  'three-cards',
  'bento-grid',
  'process-steps',
  'assertion-evidence',
  'visual-left',
  'visual-right',
  'key-metrics',
  'academic-references',
] as const

export const COVER_REMIXABLE_LAYOUT_IDS = [
  'section-divider',
  'title-content',
  'title-cover',
  'closing',
] as const

export const COVER_VISUAL_REMIXABLE_LAYOUT_IDS = [
  'visual-left',
  'visual-right',
  'title-content',
  'title-cover',
  'section-divider',
  'closing',
] as const

export function getRemixLayoutIds(outline: SlideOutline): readonly string[] {
  if (outline.items.length === 0 && (outline.title || outline.subtitle || outline.imageSrc)) {
    return outline.imageSrc ? COVER_VISUAL_REMIXABLE_LAYOUT_IDS : COVER_REMIXABLE_LAYOUT_IDS
  }
  return REMIXABLE_LAYOUT_IDS
}

export const SWITCHABLE_LAYOUT_IDS = [
  'bento-grid',
  'two-columns',
  'three-cards',
  'process-steps',
  'key-metrics',
  'comparison-matrix',
  'quadrant-matrix',
  'funnel-flow',
  'horizontal-roadmap',
  'assertion-evidence',
  'academic-references',
  'visual-left',
  'visual-right',
  'quote',
  'title-content',
] as const

export const LAYOUT_NAME_KEYS: Record<string, string> = {
  'title-cover': 'Title Cover',
  'section-divider': 'Section Divider',
  'agenda': 'Agenda',
  'title-content': 'Title & Content',
  'two-columns': 'Two Columns',
  'three-cards': 'Three Cards',
  'visual-left': 'Visual Left',
  'visual-right': 'Visual Right',
  'key-metrics': 'Key Metrics',
  'quote': 'Quote',
  'process-steps': '4-Step Process',
  'closing': 'Closing',
  'bento-grid': 'Bento Grid',
  'comparison-matrix': 'Comparison Matrix',
  'quadrant-matrix': 'Quadrant Matrix',
  'funnel-flow': 'Conversion Funnel',
  'horizontal-roadmap': 'Horizontal Roadmap',
  'kpi-chart-split': 'KPI & Chart',
  'assertion-evidence': 'Assertion-Evidence',
  'academic-references': 'Academic & References',
}

export const RECT_PATH = 'M 0 0 L 200 0 L 200 200 L 0 200 Z'
export const CIRCLE_PATH = 'M 100 0 A 50 50 0 1 1 100 200 A 50 50 0 1 1 100 0 Z'

export const roundedRectPath = (w: number, h: number, r: number) => {
  const radius = Math.min(r, w / 2, h / 2)
  return `M ${radius} 0 L ${w - radius} 0 Q ${w} 0 ${w} ${radius} L ${w} ${h - radius} Q ${w} ${h} ${w - radius} ${h} L ${radius} ${h} Q 0 ${h} 0 ${h - radius} L 0 ${radius} Q 0 0 ${radius} 0 Z`
}

export const trapezoidPath = (wTop: number, wBot: number, h: number) => {
  const maxW = Math.max(wTop, wBot)
  const topInset = Math.round(((maxW - wTop) / 2) * 10) / 10
  const botInset = Math.round(((maxW - wBot) / 2) * 10) / 10
  return `M ${topInset} 0 L ${maxW - topInset} 0 L ${maxW - botInset} ${h} L ${botInset} ${h} Z`
}

export const escapeHtml = (raw: string) =>
  raw.split('&').join('&amp;').split('<').join('&lt;').split('>').join('&gt;')

const decodeBasicEntities = (raw: string) =>
  raw
    .split('&nbsp;').join(' ')
    .split('&amp;').join('&')
    .split('&lt;').join('<')
    .split('&gt;').join('>')
    .split('&quot;').join('"')
    .split('&#39;').join('\'')

export const hasInheritableBackground = (bg?: SlideBackground): bg is SlideBackground => {
  if (!bg) return false
  if (bg.type === 'solid') return Boolean(bg.color)
  if (bg.type === 'gradient') return Boolean(bg.gradient?.colors?.length)
  if (bg.type === 'image') return Boolean(bg.image?.src) && !bg.image?.imported
  return false
}

export const resolveBgHex = (background: SlideBackground, fallbackBg: string) => {
  if (background.type === 'solid' && background.color && tinycolor(background.color).isValid()) {
    return tinycolor(background.color).toHexString()
  }
  if (background.type === 'gradient' && background.gradient?.colors?.[0]?.color) {
    const first = background.gradient.colors[0].color
    if (tinycolor(first).isValid()) return tinycolor(first).toHexString()
  }
  return tinycolor(fallbackBg).isValid() ? tinycolor(fallbackBg).toHexString() : '#ffffff'
}

export const ensureContrast = (color: string, surface: string, minRatio = 4.5, fallback?: string): string => {
  const tc = tinycolor(color)
  const bg = tinycolor(surface)
  if (!tc.isValid() || !bg.isValid()) {
    return fallback || (bg.isDark() ? '#f8fafc' : '#1f2937')
  }
  if (tinycolor.readability(tc, bg) >= minRatio) return tc.toHexString()

  const darkSurface = bg.isDark()
  let adjusted = tc.clone()
  for (let step = 0; step < 12; step++) {
    adjusted = darkSurface ? adjusted.lighten(8) : adjusted.darken(8)
    if (tinycolor.readability(adjusted, bg) >= minRatio) return adjusted.toHexString()
  }
  if (fallback && tinycolor.readability(fallback, bg) >= minRatio) {
    return tinycolor(fallback).toHexString()
  }
  return tinycolor.mostReadable(bg, ['#ffffff', '#f8fafc', '#111827', '#000000']).toHexString()
}

export const readableOnFill = (fill: string): string => {
  const preferred = tinycolor.mostReadable(fill, ['#ffffff', '#111827']).toHexString()
  if (tinycolor.readability(preferred, fill) >= 4.5) return preferred
  return tinycolor.mostReadable(fill, ['#ffffff', '#000000']).toHexString()
}

export function resolveLayoutTokens(
  theme: SlideTheme,
  currentBackground?: SlideBackground,
): LayoutTokens {
  const baseBackground: SlideBackground = hasInheritableBackground(currentBackground)
    ? JSON.parse(JSON.stringify(currentBackground))
    : {
        type: 'solid',
        color: theme.backgroundColor || '#ffffff',
      }

  const bgHex = resolveBgHex(baseBackground, theme.backgroundColor || '#ffffff')
  const bgTc = tinycolor(bgHex)
  const isDark = bgTc.isDark()

  const validPalette = (theme.themeColors || [])
    .filter(c => c && tinycolor(c).isValid() && tinycolor(c).getAlpha() >= 0.5)
    .map(c => tinycolor(c).toHexString())

  const primary = validPalette[0] || (isDark ? '#38bdf8' : '#4f46e5')
  const secondary = validPalette.find(c => c !== primary) || primary

  const surfaceColor = isDark
    ? (bgTc.getLuminance() < 0.02 ? '#1e222b' : bgTc.clone().lighten(8).toHexString())
    : (bgHex.toLowerCase() === '#ffffff'
        ? tinycolor.mix('#f4f6fa', primary, 6).toHexString()
        : tinycolor.mix(bgHex, primary, 8).darken(3).toHexString())

  const altSurfaceColor = isDark
    ? tinycolor(surfaceColor).lighten(5).toHexString()
    : tinycolor.mix(surfaceColor, bgHex, 48).toHexString()

  const visualBg = isDark
    ? (bgTc.getLuminance() < 0.02 ? '#262b38' : bgTc.clone().lighten(13).toHexString())
    : tinycolor.mix(surfaceColor, primary, 10).darken(2).toHexString()

  const borderColor = isDark
    ? tinycolor(surfaceColor).lighten(12).toHexString()
    : tinycolor(surfaceColor).darken(10).toHexString()

  const textOnBg = ensureContrast(theme.fontColor || (isDark ? '#f8fafc' : '#1f2937'), bgHex, 4.5)
  const textOnCard = ensureContrast(textOnBg, surfaceColor, 4.5)
  const textOnAltSurface = ensureContrast(textOnBg, altSurfaceColor, 4.5)

  const rawMutedBg = tinycolor.mix(textOnBg, bgHex, isDark ? 28 : 34).toHexString()
  const mutedOnBg = ensureContrast(rawMutedBg, bgHex, 4.5, textOnBg)

  const rawMutedCard = tinycolor.mix(textOnCard, surfaceColor, isDark ? 26 : 30).toHexString()
  const mutedOnCard = ensureContrast(rawMutedCard, surfaceColor, 4.5, textOnCard)

  const accentOnBg = ensureContrast(primary, bgHex, 4.5, textOnBg)
  const accentOnCard = ensureContrast(primary, surfaceColor, 4.5, textOnCard)
  const secondaryOnCard = ensureContrast(secondary, surfaceColor, 4.5, accentOnCard)

  const badgeFill = tinycolor.readability(primary, bgHex) >= 2.2
    ? primary
    : ensureContrast(primary, bgHex, 3)
  const badgeText = readableOnFill(badgeFill)

  const secondaryBadgeFill = tinycolor.readability(secondary, bgHex) >= 2.2
    ? secondary
    : ensureContrast(secondary, bgHex, 3)
  const secondaryBadgeText = readableOnFill(secondaryBadgeFill)

  const visualText = ensureContrast(mutedOnCard, visualBg, 4.5, textOnCard)

  const fontName = theme.fontName || ''
  const fontStyle = fontName ? ` font-family: ${fontName};` : ''

  return {
    baseBackground,
    bgHex,
    isDark,
    primary,
    secondary,
    palette: validPalette.length ? validPalette : [primary, secondary],
    surfaceColor,
    altSurfaceColor,
    visualBg,
    borderColor,
    textOnBg,
    textOnCard,
    textOnAltSurface,
    mutedOnBg,
    mutedOnCard,
    accentOnBg,
    accentOnCard,
    secondaryOnCard,
    badgeFill,
    badgeText,
    secondaryBadgeFill,
    secondaryBadgeText,
    visualText,
    fontName,
    fontStyle,
  }
}

interface LayoutFactory {
  W: number
  H: number
  sx: (x: number) => number
  sy: (y: number) => number
  fs: (px: number) => number
  tokens: LayoutTokens
  nextId: (prefix: string) => string
  rect: (
    left: number,
    top: number,
    width: number,
    height: number,
    fill: string,
    opts?: { radius?: number; outlineColor?: string; outlineWidth?: number; opacity?: number },
  ) => PPTShapeElement
  circle: (
    left: number,
    top: number,
    size: number,
    fill: string,
    opts?: { opacity?: number; label?: string; labelSize?: number; labelColor?: string },
  ) => PPTShapeElement
  iconBadge: (
    iconKey: VectorIconKey,
    left: number,
    top: number,
    size: number,
    fill: string,
    iconColor: string,
  ) => PPTElement[]
  textBox: (
    left: number,
    top: number,
    width: number,
    height: number,
    paragraphs: Array<{ text: string; size: number; color: string; bold?: boolean; italic?: boolean; align?: 'left' | 'center' | 'right' }>,
    opts?: { defaultColor?: string; lineHeight?: number; textType?: PPTTextElement['textType']; vAlign?: PPTTextElement['vAlign'] },
  ) => PPTTextElement
  headerElements: (titleText: string, imageSrc?: string, subtitleText?: string) => PPTElement[]
  imageElement: (src: string, left: number, top: number, width: number, height: number, radius?: number) => PPTImageElement
}

function createLayoutFactory(
  theme: SlideTheme,
  currentBackground?: SlideBackground,
  options?: { viewportSize?: number; viewportRatio?: number; uniqueIds?: boolean },
): LayoutFactory {
  const W = options?.viewportSize || 1000
  const H = W * (options?.viewportRatio || 0.5625)
  const sx = (x: number) => Math.round(x * (W / 1000) * 10) / 10
  const sy = (y: number) => Math.round(y * (H / 562.5) * 10) / 10
  const fs = (px: number) => Math.max(14, Math.round(px * Math.min(W / 1000, H / 562.5)))
  const tokens = resolveLayoutTokens(theme, currentBackground)
  let seq = 0
  const nextId = (prefix: string) => (options?.uniqueIds ? `${prefix}-${nanoid(7)}` : `${prefix}-${++seq}`)

  const rect: LayoutFactory['rect'] = (left, top, width, height, fill, opts) => {
    const w = sx(width)
    const h = sy(height)
    const hasRadius = Boolean(opts?.radius && opts.radius > 0)
    return {
      type: 'shape',
      id: nextId('lsh'),
      left: sx(left),
      top: sy(top),
      width: w,
      height: h,
      rotate: 0,
      viewBox: hasRadius ? [w, h] : [200, 200],
      path: hasRadius ? roundedRectPath(w, h, opts!.radius!) : RECT_PATH,
      fill,
      fixedRatio: false,
      ...(opts?.outlineColor ? { outline: { width: opts.outlineWidth ?? 1, style: 'solid', color: opts.outlineColor } } : {}),
      ...(opts?.opacity !== undefined ? { opacity: opts.opacity } : {}),
    }
  }

  const circle: LayoutFactory['circle'] = (left, top, size, fill, opts) => {
    const labelColor = opts?.labelColor || tokens.badgeText
    return {
      type: 'shape',
      id: nextId('lcr'),
      left: sx(left),
      top: sy(top),
      width: sx(size),
      height: sx(size),
      rotate: 0,
      viewBox: [200, 200],
      path: CIRCLE_PATH,
      fill,
      fixedRatio: true,
      ...(opts?.opacity !== undefined ? { opacity: opts.opacity } : {}),
      ...(opts?.label
        ? {
            text: {
              content: `<p style="text-align: center;"><span style="font-size: ${fs(opts.labelSize ?? 16)}px; color: ${labelColor};${tokens.fontStyle}"><strong>${escapeHtml(opts.label)}</strong></span></p>`,
              defaultFontName: tokens.fontName,
              defaultColor: labelColor,
              align: 'middle',
              lineHeight: 1.1,
              inset: [0, 0, 0, 0],
            },
          }
        : {}),
    }
  }

  const iconBadge: LayoutFactory['iconBadge'] = (iconKey, left, top, size, fill, iconColor) => {
    const pad = Math.round(size * 0.24)
    const iconSize = Math.max(12, size - pad * 2)
    return [
      rect(left, top, size, size, fill, { radius: Math.round(size * 0.28) }),
      buildIconShape(iconKey, {
        id: nextId('lic'),
        left: sx(left + pad),
        top: sy(top + pad),
        size: sx(iconSize),
        fill: iconColor,
      }),
    ]
  }

  const textBox: LayoutFactory['textBox'] = (left, top, width, height, paragraphs, opts) => {
    const defaultColor = opts?.defaultColor || paragraphs[0]?.color || tokens.textOnBg
    const content = paragraphs.map(p => {
      const inner = escapeHtml(p.text)
      const styled = p.bold ? `<strong>${inner}</strong>` : (p.italic ? `<em>${inner}</em>` : inner)
      const alignAttr = p.align ? ` style="text-align: ${p.align};"` : ''
      return `<p${alignAttr}><span style="font-size: ${fs(p.size)}px; color: ${p.color};${tokens.fontStyle}">${styled}</span></p>`
    }).join('')

    return {
      type: 'text',
      id: nextId('ltx'),
      left: sx(left),
      top: sy(top),
      width: sx(width),
      height: sy(height),
      rotate: 0,
      defaultFontName: tokens.fontName,
      defaultColor,
      lineHeight: opts?.lineHeight ?? 1.35,
      content,
      ...(opts?.textType ? { textType: opts.textType } : {}),
      ...(opts?.vAlign ? { vAlign: opts.vAlign } : {}),
    }
  }

  const imageElement: LayoutFactory['imageElement'] = (src, left, top, width, height, radius = 12) => ({
    type: 'image',
    id: nextId('lim'),
    left: sx(left),
    top: sy(top),
    width: sx(width),
    height: sy(height),
    rotate: 0,
    fixedRatio: true,
    src,
    radius,
  })

  const headerElements: LayoutFactory['headerElements'] = (titleText, imageSrc, subtitleText) => {
    const hasThumb = Boolean(imageSrc)
    const width = hasThumb ? 730 : 880
    const items: PPTElement[] = subtitleText
      ? [
          textBox(60, 24, width, 42, [
            { text: titleText, size: 25, color: tokens.textOnBg, bold: true },
          ], { textType: 'title', lineHeight: 1.15 }),
          textBox(60, 68, width, 26, [
            { text: subtitleText, size: 14, color: tokens.mutedOnBg },
          ], { textType: 'subtitle', defaultColor: tokens.mutedOnBg, lineHeight: 1.25 }),
          rect(60, 100, 64, 4, tokens.badgeFill, { radius: 2 }),
        ]
      : [
          textBox(60, 40, width, 52, [
            { text: titleText, size: 28, color: tokens.textOnBg, bold: true },
          ], { textType: 'title', lineHeight: 1.2 }),
          rect(60, 96, 64, 5, tokens.badgeFill, { radius: 2.5 }),
        ]
    if (imageSrc) {
      items.push(imageElement(imageSrc, 812, 30, 128, 72, 8))
    }
    return items
  }

  return { W, H, sx, sy, fs, tokens, nextId, rect, circle, iconBadge, textBox, headerElements, imageElement }
}

const buildStageFills = (tokens: LayoutTokens, count: number): Array<{ fill: string; text: string }> => {
  const candidates = [
    tokens.badgeFill,
    tokens.secondaryBadgeFill,
    tokens.palette[2] || tinycolor.mix(tokens.badgeFill, tokens.secondaryBadgeFill, 50).toHexString(),
    tokens.palette[3] || (tokens.isDark ? tinycolor(tokens.badgeFill).lighten(12).toHexString() : tinycolor(tokens.badgeFill).darken(14).toHexString()),
    tokens.palette[4] || tinycolor.mix(tokens.secondaryBadgeFill, tokens.surfaceColor, 25).toHexString(),
  ]
  const out: Array<{ fill: string; text: string }> = []
  for (let i = 0; i < count; i++) {
    const base = candidates[i % candidates.length]
    const distinct = tinycolor.readability(base, tokens.bgHex) >= 1.8
      ? base
      : ensureContrast(base, tokens.bgHex, 2.5)
    out.push({ fill: distinct, text: readableOnFill(distinct) })
  }
  return out
}

const buildComparisonTable = (
  f: LayoutFactory,
  headers: string[],
  rows: string[][],
  left = 60,
  top = 132,
  width = 880,
  height = 368,
): PPTTableElement => {
  const { tokens, fs, sx, sy, nextId } = f
  const colCount = Math.max(2, headers.length)
  const firstColW = 0.28
  const restColW = Math.round(((1 - firstColW) / (colCount - 1)) * 1000) / 1000
  const colWidths = [firstColW, ...Array.from({ length: colCount - 1 }, () => restColW)]

  const makeCell = (
    text: string,
    opts: { backcolor: string; color: string; bold?: boolean; size?: number; align?: 'left' | 'center' },
  ): TableCell => ({
    id: nextId('tcl'),
    colspan: 1,
    rowspan: 1,
    text,
    style: {
      backcolor: opts.backcolor,
      color: opts.color,
      bold: Boolean(opts.bold),
      fontsize: `${fs(opts.size ?? 14)}px`,
      fontname: tokens.fontName,
      align: opts.align || 'left',
      vAlign: 'middle',
    },
  })

  const data: TableCell[][] = [
    headers.map((h, ci) => makeCell(h, {
      backcolor: tokens.badgeFill,
      color: tokens.badgeText,
      bold: true,
      size: 15,
      align: ci === 0 ? 'left' : 'center',
    })),
    ...rows.map((row, ri) => {
      const isAlt = ri % 2 === 1
      const backcolor = isAlt ? tokens.altSurfaceColor : tokens.surfaceColor
      const color = isAlt ? tokens.textOnAltSurface : tokens.textOnCard
      return Array.from({ length: colCount }, (_, ci) => makeCell(row[ci] ?? '—', {
        backcolor,
        color,
        bold: ci === 0,
        size: 14,
        align: ci === 0 ? 'left' : 'center',
      }))
    }),
  ]

  const headerH = sy(58)
  const availH = Math.max(120, height - 58)
  const bodyRowH = sy(Math.min(96, Math.max(44, Math.floor(availH / Math.max(1, rows.length)))))
  const rowHeights = [headerH, ...rows.map(() => bodyRowH)]
  const totalHeight = rowHeights.reduce((sum, h) => sum + h, 0)

  return {
    type: 'table',
    id: nextId('ltb'),
    left: sx(left),
    top: sy(top),
    width: sx(width),
    height: totalHeight,
    rotate: 0,
    outline: {
      width: 1,
      style: 'solid',
      color: tokens.borderColor,
    },
    colWidths,
    cellMinHeight: sy(36),
    rowHeights,
    data,
  }
}

const buildChartWidget = (
  f: LayoutFactory,
  labels: string[],
  values: number[],
  legendLabel: string,
  left: number,
  top: number,
  width: number,
  height: number,
): PPTChartElement => {
  const { tokens, sx, sy, nextId } = f
  const chartColors = tokens.palette.map(c => (
    tinycolor.readability(c, tokens.surfaceColor) >= 2.2
      ? c
      : ensureContrast(c, tokens.surfaceColor, 3)
  ))
  return {
    type: 'chart',
    id: nextId('lch'),
    left: sx(left),
    top: sy(top),
    width: sx(width),
    height: sy(height),
    rotate: 0,
    chartType: 'bar',
    themeColors: chartColors.length ? chartColors : [tokens.badgeFill],
    textColor: tokens.textOnCard,
    lineColor: tokens.borderColor,
    data: {
      labels,
      legends: [legendLabel],
      series: [values],
    },
  }
}

export function buildThemeLayouts(
  theme: SlideTheme,
  currentBackground?: SlideBackground,
  options?: BuildThemeLayoutsOptions,
): ThemeLayoutItem[] {
  const tr = options?.t || ((key: string) => key)
  const f = createLayoutFactory(theme, currentBackground, {
    viewportSize: options?.viewportSize,
    viewportRatio: options?.viewportRatio,
    uniqueIds: false,
  })
  const { tokens, sx, sy, fs, nextId, rect, circle, iconBadge, textBox, headerElements } = f

  const makeSlide = (id: string, nameKey: string, type: SlideType, elements: PPTElement[]): ThemeLayoutItem => ({
    id,
    nameKey,
    slide: {
      id: `layout-${id}`,
      type,
      background: JSON.parse(JSON.stringify(tokens.baseBackground)),
      elements,
    },
  })

  // 1. Title Cover
  const titleCover = makeSlide('title-cover', 'Title Cover', 'cover', [
    rect(440, 174, 120, 6, tokens.badgeFill, { radius: 3 }),
    textBox(100, 198, 800, 112, [
      { text: tr('Presentation Title'), size: 46, color: tokens.textOnBg, bold: true, align: 'center' },
    ], { textType: 'title', lineHeight: 1.15 }),
    textBox(160, 326, 680, 56, [
      { text: tr('Add a subtitle or presenter name'), size: 20, color: tokens.mutedOnBg, align: 'center' },
    ], { textType: 'subtitle', lineHeight: 1.4 }),
  ])

  // 2. Section Divider
  const sectionDivider = makeSlide('section-divider', 'Section Divider', 'transition', [
    rect(0, 0, 18, 562.5, tokens.badgeFill),
    textBox(84, 152, 220, 84, [
      { text: '01', size: 56, color: tokens.accentOnBg, bold: true },
    ], { textType: 'partNumber', lineHeight: 1.1 }),
    rect(84, 244, 72, 5, tokens.badgeFill, { radius: 2.5 }),
    textBox(84, 268, 820, 74, [
      { text: tr('Section Title'), size: 40, color: tokens.textOnBg, bold: true },
    ], { textType: 'title', lineHeight: 1.2 }),
    textBox(84, 348, 720, 52, [
      { text: tr('Brief overview of this section'), size: 18, color: tokens.mutedOnBg },
    ], { textType: 'subtitle' }),
  ])

  // 3. Agenda / Outline
  const agenda = makeSlide('agenda', 'Agenda', 'contents', [
    ...headerElements(tr('Agenda')),
    ...[0, 1, 2, 3].flatMap(idx => {
      const y = 132 + idx * 96
      return [
        rect(60, y, 880, 78, tokens.surfaceColor, { radius: 10, outlineColor: tokens.borderColor }),
        circle(82, y + 18, 42, tokens.badgeFill, { label: `0${idx + 1}`, labelSize: 16, labelColor: tokens.badgeText }),
        textBox(144, y + 22, 760, 36, [
          { text: `${tr('Key topic')} ${idx + 1}`, size: 20, color: tokens.textOnCard, bold: true },
        ], { defaultColor: tokens.textOnCard, textType: 'item' }),
      ]
    }),
  ])

  // 4. Title & Content
  const titleContent = makeSlide('title-content', 'Title & Content', 'content', [
    ...headerElements(tr('Slide Title')),
    rect(60, 128, 880, 374, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
    textBox(96, 160, 808, 310, [
      { text: `•  ${tr('Add your first key point here')}`, size: 20, color: tokens.textOnCard },
      { text: `•  ${tr('Support with concise evidence or details')}`, size: 20, color: tokens.textOnCard },
      { text: `•  ${tr('Highlight the main takeaway for your audience')}`, size: 20, color: tokens.textOnCard },
    ], { defaultColor: tokens.textOnCard, lineHeight: 2.1, textType: 'content' }),
  ])

  // 5. Two Columns
  const twoColumns = makeSlide('two-columns', 'Two Columns', 'content', [
    ...headerElements(tr('Slide Title')),
    ...[
      { left: 60, heading: tr('Column One'), accent: tokens.badgeFill, accentText: tokens.accentOnCard },
      { left: 516, heading: tr('Column Two'), accent: tokens.secondaryBadgeFill, accentText: tokens.secondaryOnCard },
    ].flatMap(col => [
      rect(col.left, 130, 424, 372, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
      rect(col.left, 130, 424, 6, col.accent),
      textBox(col.left + 28, 162, 368, 44, [
        { text: col.heading, size: 22, color: col.accentText, bold: true },
      ], { defaultColor: col.accentText, textType: 'itemTitle' }),
      textBox(col.left + 28, 218, 368, 252, [
        { text: tr('Add supporting points and details for this column.'), size: 17, color: tokens.textOnCard },
      ], { defaultColor: tokens.textOnCard, lineHeight: 1.6, textType: 'item' }),
    ]),
  ])

  // 6. Three Cards
  const threeCards = makeSlide('three-cards', 'Three Cards', 'content', [
    ...headerElements(tr('Slide Title')),
    ...[0, 1, 2].flatMap(idx => {
      const left = 60 + idx * 302
      return [
        rect(left, 134, 276, 368, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
        circle(left + 24, 162, 38, tokens.badgeFill, { label: `0${idx + 1}`, labelSize: 14, labelColor: tokens.badgeText }),
        textBox(left + 24, 222, 228, 42, [
          { text: `${tr('Card Title')} ${idx + 1}`, size: 20, color: tokens.textOnCard, bold: true },
        ], { defaultColor: tokens.textOnCard, textType: 'itemTitle' }),
        textBox(left + 24, 274, 228, 198, [
          { text: tr('Concise description for this key pillar.'), size: 15, color: tokens.mutedOnCard },
        ], { defaultColor: tokens.mutedOnCard, lineHeight: 1.55, textType: 'item' }),
      ]
    }),
  ])

  // 7. Visual Left + Text Right
  const visualLeft = makeSlide('visual-left', 'Visual Left', 'content', [
    rect(60, 62, 412, 438, tokens.visualBg, { radius: 14, outlineColor: tokens.borderColor }),
    rect(196, 222, 140, 88, tokens.surfaceColor, { radius: 10, outlineColor: tokens.borderColor }),
    textBox(196, 250, 140, 34, [
      { text: tr('Visual'), size: 16, color: tokens.visualText, bold: true, align: 'center' },
    ], { defaultColor: tokens.visualText, lineHeight: 1.2 }),
    rect(512, 82, 56, 5, tokens.badgeFill, { radius: 2.5 }),
    textBox(512, 102, 428, 64, [
      { text: tr('Slide Title'), size: 30, color: tokens.textOnBg, bold: true },
    ], { textType: 'title', lineHeight: 1.2 }),
    textBox(512, 186, 428, 290, [
      { text: `•  ${tr('Add your first key point here')}`, size: 18, color: tokens.textOnBg },
      { text: `•  ${tr('Support with concise evidence or details')}`, size: 18, color: tokens.textOnBg },
      { text: `•  ${tr('Highlight the main takeaway for your audience')}`, size: 18, color: tokens.textOnBg },
    ], { defaultColor: tokens.textOnBg, lineHeight: 1.9, textType: 'content' }),
  ])

  // 8. Text Left + Visual Right
  const visualRight = makeSlide('visual-right', 'Visual Right', 'content', [
    rect(60, 82, 56, 5, tokens.badgeFill, { radius: 2.5 }),
    textBox(60, 102, 428, 64, [
      { text: tr('Slide Title'), size: 30, color: tokens.textOnBg, bold: true },
    ], { textType: 'title', lineHeight: 1.2 }),
    textBox(60, 186, 428, 290, [
      { text: `•  ${tr('Add your first key point here')}`, size: 18, color: tokens.textOnBg },
      { text: `•  ${tr('Support with concise evidence or details')}`, size: 18, color: tokens.textOnBg },
      { text: `•  ${tr('Highlight the main takeaway for your audience')}`, size: 18, color: tokens.textOnBg },
    ], { defaultColor: tokens.textOnBg, lineHeight: 1.9, textType: 'content' }),
    rect(528, 62, 412, 438, tokens.visualBg, { radius: 14, outlineColor: tokens.borderColor }),
    rect(664, 222, 140, 88, tokens.surfaceColor, { radius: 10, outlineColor: tokens.borderColor }),
    textBox(664, 250, 140, 34, [
      { text: tr('Visual'), size: 16, color: tokens.visualText, bold: true, align: 'center' },
    ], { defaultColor: tokens.visualText, lineHeight: 1.2 }),
  ])

  // 9. Key Metrics / KPI
  const keyMetrics = makeSlide('key-metrics', 'Key Metrics', 'content', [
    ...headerElements(tr('Key Metrics')),
    ...[
      { value: '42%', label: `${tr('Key Metric')} 1`, accent: tokens.accentOnCard },
      { value: '3.2x', label: `${tr('Key Metric')} 2`, accent: tokens.secondaryOnCard },
      { value: '98%', label: `${tr('Key Metric')} 3`, accent: tokens.accentOnCard },
    ].flatMap((kpi, idx) => {
      const left = 60 + idx * 302
      return [
        rect(left, 146, 276, 336, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
        textBox(left + 24, 188, 228, 86, [
          { text: kpi.value, size: 52, color: kpi.accent, bold: true, align: 'center' },
        ], { defaultColor: kpi.accent, lineHeight: 1.1 }),
        rect(left + 108, 288, 60, 4, tokens.badgeFill, { radius: 2 }),
        textBox(left + 24, 310, 228, 40, [
          { text: kpi.label, size: 18, color: tokens.textOnCard, bold: true, align: 'center' },
        ], { defaultColor: tokens.textOnCard, textType: 'itemTitle' }),
        textBox(left + 24, 356, 228, 90, [
          { text: tr('Short description'), size: 14, color: tokens.mutedOnCard, align: 'center' },
        ], { defaultColor: tokens.mutedOnCard, lineHeight: 1.5, textType: 'item' }),
      ]
    }),
  ])

  // 10. Quote / Highlight
  const quote = makeSlide('quote', 'Quote', 'content', [
    rect(112, 134, 8, 294, tokens.badgeFill, { radius: 4 }),
    textBox(152, 114, 120, 74, [
      { text: '“', size: 72, color: tokens.accentOnBg, bold: true },
    ], { defaultColor: tokens.accentOnBg, lineHeight: 1 }),
    textBox(152, 184, 736, 170, [
      { text: tr('Add a memorable quote or key insight that reinforces your message.'), size: 30, color: tokens.textOnBg, italic: true },
    ], { defaultColor: tokens.textOnBg, lineHeight: 1.45, textType: 'content' }),
    textBox(152, 378, 520, 44, [
      { text: `— ${tr('Author Name, Role')}`, size: 18, color: tokens.mutedOnBg, bold: true },
    ], { defaultColor: tokens.mutedOnBg, textType: 'subtitle' }),
  ])

  // 11. 4-Step Process / Timeline
  const processSteps = makeSlide('process-steps', '4-Step Process', 'content', [
    ...headerElements(tr('4-Step Process')),
    rect(110, 198, 780, 4, tokens.borderColor),
    ...[0, 1, 2, 3].flatMap(idx => {
      const left = 60 + idx * 226
      return [
        circle(left + 76, 174, 50, tokens.badgeFill, { label: `0${idx + 1}`, labelSize: 16, labelColor: tokens.badgeText }),
        rect(left, 246, 202, 236, tokens.surfaceColor, { radius: 10, outlineColor: tokens.borderColor }),
        textBox(left + 16, 272, 170, 42, [
          { text: `${tr('Step Title')} ${idx + 1}`, size: 18, color: tokens.textOnCard, bold: true, align: 'center' },
        ], { defaultColor: tokens.textOnCard, textType: 'itemTitle' }),
        textBox(left + 16, 326, 170, 132, [
          { text: tr('Short description'), size: 14, color: tokens.mutedOnCard, align: 'center' },
        ], { defaultColor: tokens.mutedOnCard, lineHeight: 1.5, textType: 'item' }),
      ]
    }),
  ])

  // 12. Closing / Thank You
  const closing = makeSlide('closing', 'Closing', 'end', [
    textBox(120, 186, 760, 94, [
      { text: tr('Thank You'), size: 52, color: tokens.textOnBg, bold: true, align: 'center' },
    ], { textType: 'title', lineHeight: 1.15 }),
    rect(450, 294, 100, 6, tokens.badgeFill, { radius: 3 }),
    textBox(160, 320, 680, 56, [
      { text: tr('Questions or contact details'), size: 20, color: tokens.mutedOnBg, align: 'center' },
    ], { textType: 'subtitle', lineHeight: 1.4 }),
  ])

  // 13. Bento Grid (Asymmetric 4-card layout)
  const bentoGrid = makeSlide('bento-grid', 'Bento Grid', 'content', [
    ...headerElements(tr('Bento Grid')),
    // Hero left card
    rect(60, 128, 392, 378, tokens.surfaceColor, { radius: 14, outlineColor: tokens.borderColor }),
    rect(60, 128, 392, 6, tokens.badgeFill),
    ...iconBadge('sparkles', 86, 158, 44, tokens.badgeFill, tokens.badgeText),
    textBox(86, 220, 340, 54, [
      { text: tr('Highlight'), size: 30, color: tokens.accentOnCard, bold: true },
    ], { defaultColor: tokens.accentOnCard, lineHeight: 1.15, textType: 'itemTitle' }),
    textBox(86, 286, 340, 194, [
      { text: tr('Key takeaway or primary highlight'), size: 16, color: tokens.textOnCard },
    ], { defaultColor: tokens.textOnCard, lineHeight: 1.55, textType: 'item' }),
    // Wide top-right card
    rect(472, 128, 468, 178, tokens.surfaceColor, { radius: 14, outlineColor: tokens.borderColor }),
    ...iconBadge('trending', 496, 152, 40, tokens.secondaryBadgeFill, tokens.secondaryBadgeText),
    textBox(552, 154, 364, 36, [
      { text: `${tr('Card Title')} 2`, size: 19, color: tokens.textOnCard, bold: true },
    ], { defaultColor: tokens.textOnCard, textType: 'itemTitle' }),
    textBox(496, 206, 420, 82, [
      { text: tr('Concise description for this key pillar.'), size: 15, color: tokens.mutedOnCard },
    ], { defaultColor: tokens.mutedOnCard, lineHeight: 1.5, textType: 'item' }),
    // Compact bottom-right cards
    rect(472, 326, 224, 180, tokens.surfaceColor, { radius: 14, outlineColor: tokens.borderColor }),
    ...iconBadge('target', 492, 348, 36, tokens.badgeFill, tokens.badgeText),
    textBox(492, 396, 184, 34, [
      { text: `${tr('Card Title')} 3`, size: 17, color: tokens.textOnCard, bold: true },
    ], { defaultColor: tokens.textOnCard, textType: 'itemTitle' }),
    textBox(492, 434, 184, 58, [
      { text: tr('Short description'), size: 14, color: tokens.mutedOnCard },
    ], { defaultColor: tokens.mutedOnCard, lineHeight: 1.45, textType: 'item' }),
    rect(716, 326, 224, 180, tokens.surfaceColor, { radius: 14, outlineColor: tokens.borderColor }),
    ...iconBadge('bolt', 736, 348, 36, tokens.secondaryBadgeFill, tokens.secondaryBadgeText),
    textBox(736, 396, 184, 34, [
      { text: `${tr('Card Title')} 4`, size: 17, color: tokens.textOnCard, bold: true },
    ], { defaultColor: tokens.textOnCard, textType: 'itemTitle' }),
    textBox(736, 434, 184, 58, [
      { text: tr('Short description'), size: 14, color: tokens.mutedOnCard },
    ], { defaultColor: tokens.mutedOnCard, lineHeight: 1.45, textType: 'item' }),
  ])

  // 14. Comparison Matrix (Native PPTTableElement, contrast-safe on light & dark)
  const comparisonMatrix = makeSlide('comparison-matrix', 'Comparison Matrix', 'content', [
    ...headerElements(tr('Comparison Matrix')),
    buildComparisonTable(
      f,
      [tr('Feature'), tr('Option A'), tr('Option B'), tr('Option C')],
      [
        [`${tr('Key topic')} 1`, tr('Included'), tr('Included'), tr('Limited')],
        [`${tr('Key topic')} 2`, tr('Included'), tr('Limited'), '—'],
        [`${tr('Key topic')} 3`, tr('Included'), tr('Included'), tr('Included')],
      ],
    ),
  ])

  // 15. Quadrant Matrix (2x2 Strategy Quadrant)
  const quadrantMatrix = makeSlide('quadrant-matrix', 'Quadrant Matrix', 'content', [
    ...headerElements(tr('Quadrant Matrix')),
    textBox(390, 104, 220, 26, [
      { text: tr('High Impact'), size: 14, color: tokens.accentOnBg, bold: true, align: 'center' },
    ], { defaultColor: tokens.accentOnBg, lineHeight: 1.15 }),
    rect(499, 134, 2, 364, tokens.borderColor),
    rect(76, 315, 848, 2, tokens.borderColor),
    ...[
      { left: 76, top: 138, title: tr('Quick Wins'), accent: tokens.badgeFill, titleColor: tokens.accentOnCard },
      { left: 516, top: 138, title: tr('Major Projects'), accent: tokens.secondaryBadgeFill, titleColor: tokens.secondaryOnCard },
      { left: 76, top: 330, title: tr('Fill-Ins'), accent: tokens.secondaryBadgeFill, titleColor: tokens.secondaryOnCard },
      { left: 516, top: 330, title: tr('Reconsider'), accent: tokens.badgeFill, titleColor: tokens.accentOnCard },
    ].flatMap(q => [
      rect(q.left, q.top, 408, 162, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
      rect(q.left, q.top, 6, 162, q.accent),
      textBox(q.left + 22, q.top + 18, 366, 36, [
        { text: q.title, size: 18, color: q.titleColor, bold: true },
      ], { defaultColor: q.titleColor, textType: 'itemTitle' }),
      textBox(q.left + 22, q.top + 60, 366, 86, [
        { text: tr('Concise description for this key pillar.'), size: 14, color: tokens.textOnCard },
      ], { defaultColor: tokens.textOnCard, lineHeight: 1.5, textType: 'item' }),
    ]),
    textBox(76, 504, 240, 26, [
      { text: tr('Low Effort'), size: 14, color: tokens.mutedOnBg, bold: true, align: 'left' },
    ], { defaultColor: tokens.mutedOnBg, lineHeight: 1.15 }),
    textBox(684, 504, 240, 26, [
      { text: tr('High Effort'), size: 14, color: tokens.mutedOnBg, bold: true, align: 'right' },
    ], { defaultColor: tokens.mutedOnBg, lineHeight: 1.15 }),
  ])

  // 16. Funnel Flow (4-stage Conversion / Value Funnel)
  const funnelStages = buildStageFills(tokens, 4)
  const funnelLabels = [tr('Awareness'), tr('Consideration'), tr('Evaluation'), tr('Conversion')]
  const funnelWidths: Array<[number, number]> = [[360, 312], [308, 260], [256, 208], [204, 156]]
  const funnelFlow = makeSlide('funnel-flow', 'Conversion Funnel', 'content', [
    ...headerElements(tr('Conversion Funnel')),
    ...[0, 1, 2, 3].flatMap(idx => {
      const y = 132 + idx * 94
      const [wTop, wBot] = funnelWidths[idx]
      const stageLeft = Math.round(240 - wTop / 2)
      const stage = funnelStages[idx]
      const sw = sx(wTop)
      const sh = sy(76)
      const trapEl: PPTShapeElement = {
        type: 'shape',
        id: nextId('lfn'),
        left: sx(stageLeft),
        top: sy(y),
        width: sw,
        height: sh,
        rotate: 0,
        viewBox: [sw, sh],
        path: trapezoidPath(sw, sx(wBot), sh),
        fill: stage.fill,
        fixedRatio: false,
        text: {
          content: `<p style="text-align: center;"><span style="font-size: ${fs(15)}px; color: ${stage.text};${tokens.fontStyle}"><strong>0${idx + 1} · ${escapeHtml(funnelLabels[idx])}</strong></span></p>`,
          defaultFontName: tokens.fontName,
          defaultColor: stage.text,
          align: 'middle',
          lineHeight: 1.2,
          inset: [6, 10, 6, 10],
        },
      }
      const lineStartX = stageLeft + wTop - Math.round((wTop - wBot) / 4)
      return [
        trapEl,
        rect(lineStartX, y + 37, Math.max(12, 456 - lineStartX), 2, tokens.borderColor),
        rect(456, y, 484, 76, tokens.surfaceColor, { radius: 10, outlineColor: tokens.borderColor }),
        rect(456, y, 6, 76, stage.fill),
        textBox(476, y + 10, 444, 28, [
          { text: funnelLabels[idx], size: 16, color: tokens.textOnCard, bold: true },
        ], { defaultColor: tokens.textOnCard, textType: 'itemTitle', lineHeight: 1.2 }),
        textBox(476, y + 38, 444, 30, [
          { text: tr('Short description'), size: 14, color: tokens.mutedOnCard },
        ], { defaultColor: tokens.mutedOnCard, textType: 'item', lineHeight: 1.3 }),
      ]
    }),
  ])

  // 17. Horizontal Roadmap (Q1-Q4 alternating milestone cards)
  const roadmapCenters = [170, 390, 610, 830]
  const roadmapCardLefts = [60, 230, 480, 620]
  const horizontalRoadmap = makeSlide('horizontal-roadmap', 'Horizontal Roadmap', 'content', [
    ...headerElements(tr('Horizontal Roadmap')),
    rect(170, 314, 660, 4, tokens.badgeFill, { radius: 2 }),
    ...[0, 1, 2, 3].flatMap(idx => {
      const cx = roadmapCenters[idx]
      const cardLeft = roadmapCardLefts[idx]
      const isTop = idx % 2 === 0
      const cardTop = isTop ? 128 : 362
      const stemTop = isTop ? 272 : 338
      const accent = idx % 2 === 0 ? tokens.badgeFill : tokens.secondaryBadgeFill
      const accentText = idx % 2 === 0 ? tokens.badgeText : tokens.secondaryBadgeText
      return [
        rect(cx - 1, stemTop, 2, 24, tokens.borderColor),
        circle(cx - 22, 294, 44, accent, { label: `Q${idx + 1}`, labelSize: 15, labelColor: accentText }),
        rect(cardLeft, cardTop, 320, 144, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
        rect(cardLeft, cardTop, 320, 5, accent),
        textBox(cardLeft + 18, cardTop + 18, 284, 34, [
          { text: `${tr('Milestone')} ${idx + 1}`, size: 17, color: tokens.textOnCard, bold: true },
        ], { defaultColor: tokens.textOnCard, textType: 'itemTitle' }),
        textBox(cardLeft + 18, cardTop + 56, 284, 74, [
          { text: tr('Concise description for this key pillar.'), size: 14, color: tokens.mutedOnCard },
        ], { defaultColor: tokens.mutedOnCard, lineHeight: 1.45, textType: 'item' }),
      ]
    }),
  ])

  // 18. KPI & Chart Split (Big KPI column + native PPTChartElement)
  const kpiChartSplit = makeSlide('kpi-chart-split', 'KPI & Chart', 'content', [
    ...headerElements(tr('KPI & Chart')),
    rect(60, 128, 310, 180, tokens.surfaceColor, { radius: 14, outlineColor: tokens.borderColor }),
    textBox(84, 148, 262, 62, [
      { text: '+42%', size: 44, color: tokens.accentOnCard, bold: true },
    ], { defaultColor: tokens.accentOnCard, lineHeight: 1.1 }),
    textBox(84, 214, 262, 32, [
      { text: `${tr('Key Metric')} 1`, size: 17, color: tokens.textOnCard, bold: true },
    ], { defaultColor: tokens.textOnCard, textType: 'itemTitle' }),
    textBox(84, 248, 262, 46, [
      { text: tr('Short description'), size: 14, color: tokens.mutedOnCard },
    ], { defaultColor: tokens.mutedOnCard, lineHeight: 1.4, textType: 'item' }),
    rect(60, 326, 310, 180, tokens.surfaceColor, { radius: 14, outlineColor: tokens.borderColor }),
    textBox(84, 346, 262, 62, [
      { text: '3.2x', size: 42, color: tokens.secondaryOnCard, bold: true },
    ], { defaultColor: tokens.secondaryOnCard, lineHeight: 1.1 }),
    textBox(84, 412, 262, 32, [
      { text: `${tr('Key Metric')} 2`, size: 17, color: tokens.textOnCard, bold: true },
    ], { defaultColor: tokens.textOnCard, textType: 'itemTitle' }),
    textBox(84, 446, 262, 46, [
      { text: tr('Short description'), size: 14, color: tokens.mutedOnCard },
    ], { defaultColor: tokens.mutedOnCard, lineHeight: 1.4, textType: 'item' }),
    rect(392, 128, 548, 378, tokens.surfaceColor, { radius: 14, outlineColor: tokens.borderColor }),
    textBox(416, 146, 500, 32, [
      { text: tr('Performance'), size: 16, color: tokens.textOnCard, bold: true },
    ], { defaultColor: tokens.textOnCard }),
    buildChartWidget(f, ['Q1', 'Q2', 'Q3', 'Q4'], [42, 58, 74, 91], tr('Performance'), 412, 186, 508, 304),
  ])

  // 19. Assertion-Evidence (McKinsey/BCG Consulting Layout)
  const assertionEvidence = makeSlide('assertion-evidence', 'Assertion-Evidence', 'content', [
    textBox(60, 34, 880, 68, [
      { text: tr('Key takeaway or primary highlight'), size: 25, color: tokens.textOnBg, bold: true },
    ], { textType: 'title', lineHeight: 1.25 }),
    rect(60, 108, 880, 3, tokens.badgeFill, { radius: 1.5 }),
    ...[
      { left: 60, eyebrow: `${tr('Supporting Evidence')} 1`, accent: tokens.accentOnCard, bar: tokens.badgeFill },
      { left: 514, eyebrow: `${tr('Supporting Evidence')} 2`, accent: tokens.secondaryOnCard, bar: tokens.secondaryBadgeFill },
    ].flatMap(col => [
      rect(col.left, 128, 426, 308, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
      rect(col.left, 128, 426, 5, col.bar),
      textBox(col.left + 24, 148, 378, 28, [
        { text: col.eyebrow, size: 14, color: col.accent, bold: true },
      ], { defaultColor: col.accent, textType: 'itemTitle' }),
      textBox(col.left + 24, 184, 378, 232, [
        { text: `•  ${tr('Add your first key point here')}`, size: 16, color: tokens.textOnCard },
        { text: `•  ${tr('Support with concise evidence or details')}`, size: 16, color: tokens.textOnCard },
      ], { defaultColor: tokens.textOnCard, lineHeight: 1.75, textType: 'item' }),
    ]),
    rect(60, 454, 880, 58, tokens.surfaceColor, { radius: 10, outlineColor: tokens.borderColor }),
    rect(60, 454, 6, 58, tokens.badgeFill),
    textBox(82, 466, 840, 34, [
      { text: `${tr('Source & Takeaway')}: ${tr('Highlight the main takeaway for your audience')}`, size: 14, color: tokens.textOnCard, bold: true },
    ], { defaultColor: tokens.textOnCard, textType: 'footer', lineHeight: 1.35 }),
  ])

  // 20. Academic & References (Conference Slide + References Footer)
  const academicReferences = makeSlide('academic-references', 'Academic & References', 'content', [
    ...headerElements(tr('Key Findings')),
    ...[0, 1].flatMap(idx => {
      const left = 60 + idx * 454
      return [
        rect(left, 124, 426, 274, tokens.surfaceColor, { radius: 10, outlineColor: tokens.borderColor }),
        textBox(left + 24, 144, 378, 34, [
          { text: `${tr('Key Findings')} ${idx + 1}`, size: 18, color: idx === 0 ? tokens.accentOnCard : tokens.secondaryOnCard, bold: true },
        ], { defaultColor: idx === 0 ? tokens.accentOnCard : tokens.secondaryOnCard, textType: 'itemTitle' }),
        textBox(left + 24, 186, 378, 194, [
          { text: `•  ${tr('Add your first key point here')}`, size: 15, color: tokens.textOnCard },
          { text: `•  ${tr('Support with concise evidence or details')}`, size: 15, color: tokens.textOnCard },
        ], { defaultColor: tokens.textOnCard, lineHeight: 1.7, textType: 'item' }),
      ]
    }),
    rect(60, 412, 880, 2, tokens.borderColor),
    textBox(60, 422, 880, 110, [
      { text: `${tr('References')}:`, size: 14, color: tokens.accentOnBg, bold: true },
      { text: `1. ${tr('Author et al. (2025). Study title. Journal Name.')}`, size: 14, color: tokens.mutedOnBg },
    ], { defaultColor: tokens.mutedOnBg, lineHeight: 1.45, textType: 'footer' }),
  ])

  return [
    titleCover,
    sectionDivider,
    agenda,
    titleContent,
    twoColumns,
    threeCards,
    visualLeft,
    visualRight,
    keyMetrics,
    quote,
    processSteps,
    closing,
    bentoGrid,
    comparisonMatrix,
    quadrantMatrix,
    funnelFlow,
    horizontalRoadmap,
    kpiChartSplit,
    assertionEvidence,
    academicReferences,
  ]
}

// ============================================================================
// Content-Preserving Slide Outline Extractor & Deterministic Reflow Engine
// ============================================================================

const isWhitespace = (ch: string) => !ch.trim()

const normalizeSpaces = (raw: string): string => {
  let out = ''
  let prevSpace = false
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (isWhitespace(ch)) {
      if (!prevSpace) {
        out += ' '
        prevSpace = true
      }
    }
    else {
      out += ch
      prevSpace = false
    }
  }
  return out.trim()
}

const stripLeadingBullet = (raw: string): string => {
  let s = raw.trim()
  const prefixes = ['•', '▪', '◦', '–', '—', '-', '*', '·', '►']
  for (const p of prefixes) {
    if (s.startsWith(p)) {
      const rest = s.slice(p.length)
      if (!rest || isWhitespace(rest[0])) {
        s = rest.trim()
        break
      }
    }
  }
  // Strip leading "1. " / "01. " numbered prefix only when followed by space
  let digitEnd = 0
  while (digitEnd < s.length && s[digitEnd] >= '0' && s[digitEnd] <= '9') digitEnd++
  if (digitEnd > 0 && digitEnd <= 2 && (s[digitEnd] === '.' || s[digitEnd] === ')') && isWhitespace(s[digitEnd + 1] || '')) {
    const after = s.slice(digitEnd + 1).trim()
    if (after) return after
  }
  return s
}

const htmlToLines = (html: string): string[] => {
  if (!html) return []
  let s = html
  const breaks = ['</p>', '</li>', '</div>', '</h1>', '</h2>', '</h3>', '</h4>', '<br/>', '<br />', '<br>']
  for (const tag of breaks) {
    s = s.split(tag).join('\n').split(tag.toUpperCase()).join('\n')
  }
  const plain = decodeBasicEntities(stripHtmlTags(s, ''))
  return plain
    .split('\n')
    .map(line => normalizeSpaces(line))
    .filter(Boolean)
}

const isDecorativeShortBadge = (text: string, el: PPTElement): boolean => {
  const t = text.trim()
  if (!t) return true
  if (t === '“' || t === '”' || t === '"' || t === '—' || t === '–') return true
  if (t.length <= 2 && [...t].every(c => c >= '0' && c <= '9') && (el.width <= 120 || el.type === 'shape')) return true
  if (t.length === 2 && (t[0] === 'Q' || t[0] === 'q') && t[1] >= '1' && t[1] <= '4' && el.type === 'shape') return true
  return false
}

const isReferenceText = (text: string): boolean => {
  const lower = text.trim().toLowerCase()
  return lower.startsWith('references:')
    || lower.startsWith('reference:')
    || lower.startsWith('source:')
    || lower.startsWith('sources:')
    || lower.startsWith('参考文献')
    || lower.startsWith('来源')
}

const splitHeadingBody = (line: string): SlideOutlineItem => {
  const cleaned = stripLeadingBullet(line)
  const seps = [': ', '：', ' — ', ' - ']
  for (const sep of seps) {
    const idx = cleaned.indexOf(sep)
    if (idx > 1 && idx <= 56) {
      const h = cleaned.slice(0, idx).trim()
      const b = cleaned.slice(idx + sep.length).trim()
      if (h && b) return { heading: h, body: b }
    }
  }
  return { heading: cleaned, body: '' }
}

const extractMetricToken = (item: SlideOutlineItem, fallback: string): string => {
  const combined = `${item.heading} ${item.body}`
  const tokens = combined.split(' ')
  for (const raw of tokens) {
    const tok = raw.trim().split(',').join('').split('(').join('').split(')').join('')
    if (!tok || tok.length > 10) continue
    let hasDigit = false
    for (let i = 0; i < tok.length; i++) {
      if (tok[i] >= '0' && tok[i] <= '9') {
        hasDigit = true
        break
      }
    }
    if (hasDigit) return raw.trim()
  }
  return fallback
}

const extractNumberValue = (item: SlideOutlineItem, fallback: number): number => {
  const combined = `${item.heading} ${item.body}`
  let cur = ''
  for (let i = 0; i <= combined.length; i++) {
    const ch = combined[i] || ''
    if ((ch >= '0' && ch <= '9') || (ch === '.' && cur.length > 0 && !cur.includes('.'))) {
      cur += ch
    }
    else if (cur) {
      const n = Number(cur)
      if (Number.isFinite(n) && n > 0) return n
      cur = ''
    }
  }
  return fallback
}

export function hasNonReflowableElements(
  slide: Slide,
  viewportSize = 1000,
  viewportRatio = 0.5625,
): boolean {
  const els = (slide.elements || []) as PPTElement[]
  const canvasArea = Math.max(1, viewportSize * (viewportSize * viewportRatio))
  let foregroundImages = 0
  for (const el of els) {
    if (
      el.type === 'chart'
      || el.type === 'table'
      || el.type === 'video'
      || el.type === 'audio'
      || el.type === 'latex'
      || el.type === 'line'
    ) {
      return true
    }
    if (el.type === 'image' && el.src && el.width * el.height < canvasArea * 0.85) {
      foregroundImages++
      if (foregroundImages >= 2) return true
    }
  }
  return false
}

const WATERMARK_PHRASES = [
  'created using chatslide',
  'created with chatslide',
  'created by chatslide',
  'made with chatslide',
  'powered by chatslide',
  'created using drlambda',
  'created with drlambda',
  'created by drlambda',
  '使用chatslide创建',
  '使用chatslide創建',
  '由chatslide创建',
  '由chatslide創建',
  'creado usando chatslide',
  'creado utilizando chatslide',
  'créé en utilisant chatslide',
  'erstellt mit chatslide',
  'criado usando chatslide',
  'chatslideを使用して作成されました',
  'chatslide를 사용하여 만들었습니다',
  'создано с использованием chatslide',
  'створено за допомогою chatslide',
  'تم الإنشاء باستخدام chatslide',
  'נוצר באמצעות chatslide',
  'chatslide का उपयोग करके बनाया गया',
]

const AUTHOR_BYLINE_PREFIXES = [
  'created by ',
  'authored by ',
  'presented by ',
  'prepared by ',
  'creado por ',
  'créé par ',
  'erstellt von ',
  'criado por ',
  'создано ',
  'створено ',
  'أنشأه ',
  'נוצר על ידי ',
]

const AUTHOR_BYLINE_SUFFIXES = [
  ' 创建',
  ' 創建',
  ' が作成',
  ' 제작',
  ' द्वारा निर्मित',
]

const BYLINE_CLAUSE_MARKERS = [' in ', ' on ', ' for ', ' to ', ' that ', ' which ', ' with ', ' from ', ' at ', ' as ']

const isShortAuthorByline = (rawLine: string, maxFont: number): boolean => {
  if (maxFont > 20) return false
  const cleaned = normalizeSpaces(rawLine)
  if (!cleaned || cleaned.length > 64) return false
  const first = cleaned[0]
  if ('•·-*–—'.includes(first)) return false
  const last = cleaned[cleaned.length - 1]
  if ('.?!;。？！'.includes(last)) return false
  const lower = cleaned.toLowerCase()

  let author = ''
  let matchedSuffix = false
  for (const prefix of AUTHOR_BYLINE_PREFIXES) {
    if (lower.startsWith(prefix)) {
      author = cleaned.slice(prefix.length).trim()
      break
    }
  }
  if (!author) {
    for (const suffix of AUTHOR_BYLINE_SUFFIXES) {
      if (lower.endsWith(suffix)) {
        author = cleaned.slice(0, cleaned.length - suffix.length).trim()
        matchedSuffix = true
        break
      }
    }
  }
  if (!author) return false
  if (author.length > 40 || (!matchedSuffix && author.length < 2)) return false
  for (const ch of author) {
    if ((ch >= '0' && ch <= '9') || ',:;()[]'.includes(ch)) return false
  }
  const authorLower = ` ${author.toLowerCase()} `
  if (BYLINE_CLAUSE_MARKERS.some(marker => authorLower.includes(marker))) return false
  const tokens = author.split(' ').filter(Boolean)
  return tokens.length >= 1 && tokens.length <= 4
}

const ensureHtmlContrastOnBg = (html: string, bgHex: string, fallbackColor: string): string => {
  const parts = html.split('style="')
  if (parts.length <= 1) return html
  for (let i = 1; i < parts.length; i++) {
    const closeIdx = parts[i].indexOf('"')
    if (closeIdx < 0) continue
    const styleBody = parts[i].slice(0, closeIdx)
    const rest = parts[i].slice(closeIdx)
    const decls = styleBody.split(';').map(decl => {
      const colonIdx = decl.indexOf(':')
      if (colonIdx < 0) return decl
      const prop = decl.slice(0, colonIdx).trim().toLowerCase()
      if (prop !== 'color') return decl
      const val = decl.slice(colonIdx + 1).trim()
      const tc = tinycolor(val)
      if (tc.isValid() && tinycolor.readability(tc, bgHex) >= 4.5) return decl
      return `color: ${fallbackColor}`
    })
    parts[i] = `${decls.join(';')}${rest}`
  }
  return parts.join('style="')
}

const isTransparentColorValue = (raw?: string): boolean => {
  const trimmed = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (!trimmed || trimmed === 'none' || trimmed === 'transparent') return true
  const tc = tinycolor(trimmed)
  return tc.isValid() && tc.getAlpha() === 0
}

const isPlainTextBoxElement = (el: PPTElement): boolean => {
  if (el.type !== 'text' && el.type !== 'shape') return false
  if (!isTransparentColorValue(el.fill)) return false
  if (el.type === 'shape' && (el.gradient || el.pattern)) return false
  const outlineWidth = el.outline?.width ?? 0
  const hasVisibleOutline = outlineWidth > 0 && (!el.outline?.color?.trim() || !isTransparentColorValue(el.outline.color))
  return !hasVisibleOutline
}

const isWatermarkOrAttribution = (
  lines: string[],
  el: PPTElement,
  maxFont: number,
  viewportHeight: number,
): boolean => {
  const joined = normalizeSpaces(lines.join(' ')).toLowerCase()
  if (!joined) return false
  const compact = joined.split(' ').join('')
  if (
    lines.length <= 2
    && joined.length <= 100
    && maxFont <= 18
    && WATERMARK_PHRASES.some(phrase => joined.includes(phrase) || compact.includes(phrase.split(' ').join('')))
  ) {
    return true
  }
  // Author-attribution bylines emitted on cover slides (plain text or borderless transparent PPTX text-box shape in lower half)
  if (
    isPlainTextBoxElement(el)
    && el.top >= viewportHeight * 0.5
    && lines.length === 1
    && isShortAuthorByline(lines[0], maxFont)
  ) {
    return true
  }
  // Small single-line footer/watermark tucked at the bottom edge of a slide (e.g. brand footer, 9px attribution)
  if (
    lines.length === 1
    && maxFont <= 11
    && el.top >= viewportHeight * 0.85
    && joined.length <= 80
    && !isReferenceText(lines[0])
  ) {
    return true
  }
  return false
}

export function extractSlideOutline(
  slide: Slide,
  options?: { t?: (key: string) => string; viewportHeight?: number },
): SlideOutline {
  const tr = options?.t || ((key: string) => key)
  const viewportHeight = options?.viewportHeight ?? 562.5
  const localizedVisual = tr('Visual').trim().toLowerCase()
  const els = (slide.elements || []) as PPTElement[]
  const sorted = els
    .slice()
    .sort((a, b) => (Math.abs(a.top - b.top) > 22 ? a.top - b.top : a.left - b.left))

  // Extract first non-backdrop content image (fallback to any image if all are large)
  const images = sorted.filter((e): e is PPTImageElement => e.type === 'image' && Boolean(e.src))
  const nonBackdropImage = images.find(img => img.width * img.height < 1000 * 562.5 * 0.85) || images[0]
  const imageSrc = nonBackdropImage?.src

  // Collect readable text blocks
  interface TextBlock {
    el: PPTTextElement | PPTShapeElement
    lines: string[]
    maxFont: number
    textType?: string
  }

  const blocks: TextBlock[] = []
  const watermarks: PPTElement[] = []
  for (const el of sorted) {
    if (el.type === 'text') {
      const lines = htmlToLines(el.content)
      if (!lines.length) continue
      if (lines.length === 1 && isDecorativeShortBadge(lines[0], el)) continue
      const sizes = fontSizesPx(el.content)
      const maxFont = sizes.length ? Math.max(...sizes) : 16
      if (isWatermarkOrAttribution(lines, el, maxFont, viewportHeight)) {
        watermarks.push(JSON.parse(JSON.stringify(el)))
        continue
      }
      blocks.push({
        el,
        lines,
        maxFont,
        textType: el.textType,
      })
    }
    else if (el.type === 'shape' && el.text?.content) {
      const lines = htmlToLines(el.text.content)
      if (!lines.length) continue
      if (lines.length === 1 && isDecorativeShortBadge(lines[0], el)) continue
      const sizes = fontSizesPx(el.text.content)
      const maxFont = sizes.length ? Math.max(...sizes) : 16
      if (isWatermarkOrAttribution(lines, el, maxFont, viewportHeight)) {
        watermarks.push(JSON.parse(JSON.stringify(el)))
        continue
      }
      blocks.push({
        el,
        lines,
        maxFont,
        textType: el.text.type,
      })
    }
  }

  // Pick title block
  let titleIdx = blocks.findIndex(b => b.textType === 'title')
  if (titleIdx < 0 && blocks.length) {
    let bestScore = -Infinity
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i]
      if (b.textType === 'footer' || isReferenceText(b.lines[0])) continue
      const score = b.maxFont * 2 - b.el.top * 0.08
      if (score > bestScore) {
        bestScore = score
        titleIdx = i
      }
    }
  }

  let title = ''
  let subtitle: string | undefined
  const references: string[] = []
  const remaining: TextBlock[] = []

  blocks.forEach((b, idx) => {
    if (idx === titleIdx) {
      title = stripLeadingBullet(b.lines[0])
      if (b.lines.length > 1 && !subtitle) {
        subtitle = b.lines.slice(1).join(' ')
      }
      return
    }
    if (b.textType === 'footer' || isReferenceText(b.lines[0])) {
      for (const l of b.lines) {
        const lower = l.toLowerCase()
        if (lower === 'references:' || lower === 'reference:' || lower === '参考文献:' || lower === '参考文献：') continue
        references.push(l)
      }
      return
    }
    if (b.textType === 'subtitle' && !subtitle) {
      subtitle = b.lines.join(' ')
      return
    }
    // Skip placeholder "Visual" badge (English or localized) inside visual placeholder layouts
    const singleLower = b.lines.length === 1 ? b.lines[0].trim().toLowerCase() : ''
    if (singleLower && (singleLower === 'visual' || singleLower === localizedVisual) && b.el.width <= 180) return
    remaining.push(b)
  })

  const items: SlideOutlineItem[] = []
  const used = new Set<number>()

  // Cover, transition, and closing slides commonly tag their subtitle as `content` or untyped text.
  // Keep those non-bullet blocks as subtitle text so remixing them does not promote them into bullets.
  const isCoverOrDivider = slide.type === 'cover' || slide.type === 'transition' || slide.type === 'end'
  if (
    isCoverOrDivider
    && remaining.length > 0
    && remaining.length <= 2
    && !remaining.some(b => b.textType === 'itemTitle' || b.textType === 'item' || b.lines.length > 2)
  ) {
    const titleTop = titleIdx >= 0 ? blocks[titleIdx].el.top : -Infinity
    const belowOrSame = remaining.filter(b => b.el.top >= titleTop)
    const subtitleBlocks = belowOrSame.length ? belowOrSame : remaining
    const joinedSubtitle = subtitleBlocks.map(b => stripLeadingBullet(b.lines.join(' '))).filter(Boolean).join(' · ')
    if (joinedSubtitle) {
      subtitle = subtitle ? `${subtitle} · ${joinedSubtitle}` : joinedSubtitle
    }
    remaining.forEach((_, idx) => used.add(idx))
  }

  // Pair itemTitle + closest item below/beside it
  for (let i = 0; i < remaining.length; i++) {
    if (used.has(i)) continue
    const b = remaining[i]
    if (b.textType === 'itemTitle') {
      let bestMatch = -1
      let bestDist = Infinity
      for (let j = 0; j < remaining.length; j++) {
        if (j === i || used.has(j)) continue
        const c = remaining[j]
        if (c.textType !== 'item') continue
        const dx = Math.abs(c.el.left - b.el.left)
        const dy = c.el.top - b.el.top
        if (dx <= 140 && dy >= -20 && dy <= 220) {
          const dist = dx + Math.abs(dy)
          if (dist < bestDist) {
            bestDist = dist
            bestMatch = j
          }
        }
      }
      used.add(i)
      if (bestMatch >= 0) {
        used.add(bestMatch)
        const bodyLines = remaining[bestMatch].lines.map(stripLeadingBullet).filter(Boolean)
        items.push({
          heading: stripLeadingBullet(b.lines.join(' ')),
          body: bodyLines.join('\n'),
          ...(bodyLines.length > 1 ? { bullets: bodyLines } : {}),
        })
      }
      else {
        items.push({ heading: stripLeadingBullet(b.lines.join(' ')), body: '' })
      }
    }
  }

  // Remaining unpaired blocks
  for (let i = 0; i < remaining.length; i++) {
    if (used.has(i)) continue
    const b = remaining[i]
    if (b.lines.length === 1) {
      items.push(splitHeadingBody(b.lines[0]))
    }
    else {
      // Check if all lines look like bullet items
      for (const line of b.lines) {
        items.push(splitHeadingBody(line))
      }
    }
  }

  // Extract from native tables if items are sparse
  if (!items.length) {
    const table = sorted.find((e): e is PPTTableElement => e.type === 'table')
    if (table?.data?.length) {
      for (let r = 1; r < table.data.length; r++) {
        const cells = table.data[r].map(c => normalizeSpaces(c.text)).filter(Boolean)
        if (!cells.length) continue
        items.push({
          heading: cells[0],
          body: cells.slice(1).join(' · '),
        })
      }
    }
  }

  // Extract from native charts if items are still sparse
  if (!items.length) {
    const chart = sorted.find((e): e is PPTChartElement => e.type === 'chart')
    if (chart?.data?.labels?.length) {
      const series0 = chart.data.series?.[0] || []
      chart.data.labels.forEach((label, idx) => {
        const val = series0[idx]
        items.push({
          heading: String(label),
          body: val !== undefined ? String(val) : '',
        })
      })
    }
  }

  // Deduplicate identical items
  const seen = new Set<string>()
  const deduped: SlideOutlineItem[] = []
  for (const item of items) {
    const key = `${item.heading.toLowerCase()}|${item.body.toLowerCase()}`
    if (!item.heading && !item.body) continue
    if (seen.has(key)) continue
    seen.add(key)
    deduped.push(item)
  }

  return {
    title: title || (deduped[0]?.heading || ''),
    ...(subtitle ? { subtitle } : {}),
    items: deduped,
    ...(imageSrc ? { imageSrc } : {}),
    ...(references.length ? { references } : {}),
    ...(watermarks.length ? { watermarks } : {}),
  }
}

const itemBodyLines = (item: SlideOutlineItem): string[] => {
  if (item.bullets?.length) return item.bullets.filter(Boolean)
  if (!item.body) return []
  return item.body.split('\n').map(s => s.trim()).filter(Boolean)
}

const formatItemLine = (item: SlideOutlineItem): string => {
  const body = itemBodyLines(item).join(' · ')
  if (item.heading && body) return `${item.heading}: ${body}`
  return item.heading || body
}

const bucketItems = (items: SlideOutlineItem[], bucketCount: number, fallbackLabel: (idx: number) => SlideOutlineItem): SlideOutlineItem[] => {
  if (!items.length) {
    return Array.from({ length: bucketCount }, (_, i) => fallbackLabel(i))
  }
  if (items.length <= bucketCount) {
    const out = items.slice()
    while (out.length < bucketCount) out.push(fallbackLabel(out.length))
    return out
  }
  // Distribute all extra items evenly into the buckets as multi-line bullets so no item is ever lost
  const groups: SlideOutlineItem[][] = Array.from({ length: bucketCount }, () => [])
  items.forEach((item, idx) => {
    const bucket = Math.min(bucketCount - 1, Math.floor((idx * bucketCount) / items.length))
    groups[bucket].push(item)
  })
  return groups.map((group, idx) => {
    if (!group.length) return fallbackLabel(idx)
    if (group.length === 1) return group[0]
    const lines = [
      ...itemBodyLines(group[0]),
      ...group.slice(1).map(formatItemLine),
    ].filter(Boolean)
    return {
      heading: group[0].heading,
      body: lines.join('\n'),
      ...(lines.length > 1 ? { bullets: lines } : {}),
    }
  })
}

export function reflowSlideToLayout(
  slide: Slide,
  layoutId: string,
  theme: SlideTheme,
  viewportSize = 1000,
  viewportRatio = 0.5625,
  options?: { t?: (key: string) => string; outline?: SlideOutline },
): Slide {
  const tr = options?.t || ((key: string) => key)
  const outline = options?.outline || extractSlideOutline(slide, { t: tr, viewportHeight: viewportSize * viewportRatio })
  const titleText = outline.title || tr('Slide Title')
  const subtitleText = outline.subtitle
  const items = outline.items
  const hasRealText = Boolean(outline.title || subtitleText)
  const hasRealContent = Boolean(hasRealText || outline.imageSrc)
  const coverTitleText = outline.title || subtitleText || ''
  const coverSubtitleText = outline.title ? subtitleText : undefined
  const coverTitleMetrics = (widthPx: number, baseFontPx: number) => {
    const len = coverTitleText.length
    const fontSize = len > 68 ? Math.max(24, baseFontPx - 8) : (len > 44 ? Math.max(28, baseFontPx - 4) : baseFontPx)
    const charsPerLine = Math.max(12, Math.floor((widthPx - 20) / (fontSize * 0.56)))
    const lines = Math.min(5, Math.max(1, Math.ceil(len / charsPerLine)))
    const height = Math.round(lines * fontSize * 1.24 + 28)
    return { fontSize, height }
  }
  const coverReferenceElements = (): PPTElement[] => {
    if (!outline.references?.length) return []
    const top = outline.watermarks?.length ? 478 : 514
    return [
      textBox(60, top, 880, 34, [
        { text: outline.references.join(' · '), size: 13, color: tokens.mutedOnBg },
      ], { defaultColor: tokens.mutedOnBg, lineHeight: 1.3, textType: 'footer' }),
    ]
  }
  const f = createLayoutFactory(theme, slide.background, {
    viewportSize,
    viewportRatio,
    uniqueIds: true,
  })
  const { tokens, sx, sy, fs, nextId, rect, circle, iconBadge, textBox, headerElements, imageElement } = f

  const bulletParagraphs = (list: SlideOutlineItem[], size: number, color: string) => {
    const effective = list.length
      ? list
      : [
          { heading: tr('Add your first key point here'), body: '' },
          { heading: tr('Support with concise evidence or details'), body: '' },
          { heading: tr('Highlight the main takeaway for your audience'), body: '' },
        ]
    const dynamicSize = effective.length > 5 ? Math.max(14, size - 3) : (effective.length > 3 ? Math.max(14, size - 2) : size)
    return effective.map(item => ({
      text: `•  ${formatItemLine(item)}`,
      size: dynamicSize,
      color,
    }))
  }

  const itemBodyParagraphs = (
    item: SlideOutlineItem,
    size: number,
    color: string,
    fallback: string,
    align?: 'left' | 'center' | 'right',
  ) => {
    const lines = itemBodyLines(item)
    if (!lines.length) {
      return [{ text: fallback, size, color, ...(align ? { align } : {}) }]
    }
    if (lines.length === 1) {
      return [{ text: lines[0], size, color, ...(align ? { align } : {}) }]
    }
    const lineSize = Math.max(14, lines.length > 3 ? size - 1 : size)
    return lines.map(line => ({
      text: `•  ${line}`,
      size: lineSize,
      color,
      ...(align ? { align } : {}),
    }))
  }

  let elements: PPTElement[] = []
  let slideType: SlideType = 'content'

  switch (layoutId) {
    case 'title-cover': {
      slideType = 'cover'
      if (!hasRealText && outline.imageSrc) {
        elements = [
          rect(112, 64, 776, 408, tokens.visualBg, { radius: 16, outlineColor: tokens.borderColor }),
          imageElement(outline.imageSrc, 126, 78, 748, 380, 12),
          ...coverReferenceElements(),
        ]
      }
      else if (outline.imageSrc) {
        const tm = coverTitleMetrics(456, 38)
        const titleTop = coverSubtitleText ? Math.max(108, Math.round(230 - tm.height / 2)) : Math.max(128, Math.round(268 - tm.height / 2))
        elements = [
          rect(60, titleTop - 24, 88, 6, tokens.badgeFill, { radius: 3 }),
          textBox(60, titleTop, 456, tm.height, [
            { text: coverTitleText || titleText, size: tm.fontSize, color: tokens.textOnBg, bold: true },
          ], { textType: 'title', lineHeight: 1.18 }),
          ...(coverSubtitleText
            ? [
                textBox(60, titleTop + tm.height + 12, 456, Math.max(64, 466 - (titleTop + tm.height + 12)), [
                  { text: coverSubtitleText, size: 19, color: tokens.mutedOnBg },
                ], { textType: 'subtitle', defaultColor: tokens.mutedOnBg, lineHeight: 1.4 }),
              ]
            : []),
          rect(544, 92, 396, 378, tokens.visualBg, { radius: 14, outlineColor: tokens.borderColor }),
          imageElement(outline.imageSrc, 556, 104, 372, 354, 10),
          ...coverReferenceElements(),
        ]
      }
      else {
        const tm = coverTitleMetrics(800, 42)
        const titleTop = coverSubtitleText ? Math.max(120, Math.round(234 - tm.height / 2)) : Math.max(146, Math.round(268 - tm.height / 2))
        elements = [
          rect(440, titleTop - 26, 120, 6, tokens.badgeFill, { radius: 3 }),
          textBox(100, titleTop, 800, tm.height, [
            { text: coverTitleText || titleText, size: tm.fontSize, color: tokens.textOnBg, bold: true, align: 'center' },
          ], { textType: 'title', lineHeight: 1.18 }),
          ...(coverSubtitleText
            ? [
                textBox(140, titleTop + tm.height + 12, 720, Math.max(64, 466 - (titleTop + tm.height + 12)), [
                  { text: coverSubtitleText, size: 20, color: tokens.mutedOnBg, align: 'center' },
                ], { textType: 'subtitle', defaultColor: tokens.mutedOnBg, lineHeight: 1.4 }),
              ]
            : []),
          ...coverReferenceElements(),
        ]
      }
      break
    }

    case 'section-divider': {
      slideType = 'transition'
      if (!hasRealText && outline.imageSrc) {
        elements = [
          rect(0, 0, 18, 562.5, tokens.badgeFill),
          rect(84, 72, 832, 396, tokens.visualBg, { radius: 14, outlineColor: tokens.borderColor }),
          imageElement(outline.imageSrc, 98, 86, 804, 368, 10),
          ...coverReferenceElements(),
        ]
      }
      else if (outline.imageSrc) {
        const tm = coverTitleMetrics(464, 36)
        const titleTop = coverSubtitleText ? Math.max(108, Math.round(232 - tm.height / 2)) : Math.max(132, Math.round(268 - tm.height / 2))
        elements = [
          rect(0, 0, 18, 562.5, tokens.badgeFill),
          rect(72, titleTop - 24, 72, 5, tokens.badgeFill, { radius: 2.5 }),
          textBox(72, titleTop, 464, tm.height, [
            { text: coverTitleText || titleText, size: tm.fontSize, color: tokens.textOnBg, bold: true },
          ], { textType: 'title', lineHeight: 1.2 }),
          ...(coverSubtitleText
            ? [
                textBox(72, titleTop + tm.height + 12, 464, Math.max(64, 466 - (titleTop + tm.height + 12)), [
                  { text: coverSubtitleText, size: 18, color: tokens.mutedOnBg },
                ], { textType: 'subtitle', defaultColor: tokens.mutedOnBg, lineHeight: 1.4 }),
              ]
            : []),
          rect(564, 92, 376, 378, tokens.visualBg, { radius: 14, outlineColor: tokens.borderColor }),
          imageElement(outline.imageSrc, 576, 104, 352, 354, 10),
          ...coverReferenceElements(),
        ]
      }
      else {
        const tm = coverTitleMetrics(820, 40)
        const titleTop = coverSubtitleText ? Math.max(120, Math.round(236 - tm.height / 2)) : Math.max(150, Math.round(268 - tm.height / 2))
        elements = [
          rect(0, 0, 18, 562.5, tokens.badgeFill),
          rect(84, titleTop - 24, 72, 5, tokens.badgeFill, { radius: 2.5 }),
          textBox(84, titleTop, 820, tm.height, [
            { text: coverTitleText || titleText, size: tm.fontSize, color: tokens.textOnBg, bold: true },
          ], { textType: 'title', lineHeight: 1.2 }),
          ...(coverSubtitleText
            ? [
                textBox(84, titleTop + tm.height + 12, 760, Math.max(64, 466 - (titleTop + tm.height + 12)), [
                  { text: coverSubtitleText, size: 20, color: tokens.mutedOnBg },
                ], { textType: 'subtitle', defaultColor: tokens.mutedOnBg, lineHeight: 1.4 }),
              ]
            : []),
          ...coverReferenceElements(),
        ]
      }
      break
    }

    case 'closing': {
      slideType = 'end'
      if (!hasRealText && outline.imageSrc) {
        elements = [
          rect(72, 72, 856, 396, tokens.surfaceColor, { radius: 16, outlineColor: tokens.borderColor }),
          rect(72, 72, 856, 6, tokens.badgeFill),
          imageElement(outline.imageSrc, 108, 102, 784, 340, 12),
          ...coverReferenceElements(),
        ]
      }
      else if (outline.imageSrc) {
        const tm = coverTitleMetrics(432, 36)
        const titleTop = coverSubtitleText ? Math.max(122, Math.round(234 - tm.height / 2)) : Math.max(146, Math.round(268 - tm.height / 2))
        elements = [
          rect(60, 92, 880, 378, tokens.surfaceColor, { radius: 16, outlineColor: tokens.borderColor }),
          rect(60, 92, 880, 6, tokens.badgeFill),
          textBox(100, titleTop, 432, tm.height, [
            { text: coverTitleText || titleText, size: tm.fontSize, color: tokens.textOnCard, bold: true },
          ], { textType: 'title', defaultColor: tokens.textOnCard, lineHeight: 1.2 }),
          ...(coverSubtitleText
            ? [
                textBox(100, titleTop + tm.height + 12, 432, Math.max(60, 452 - (titleTop + tm.height + 12)), [
                  { text: coverSubtitleText, size: 18, color: tokens.mutedOnCard },
                ], { textType: 'subtitle', defaultColor: tokens.mutedOnCard, lineHeight: 1.4 }),
              ]
            : []),
          imageElement(outline.imageSrc, 560, 122, 344, 318, 12),
          ...coverReferenceElements(),
        ]
      }
      else {
        const tm = coverTitleMetrics(752, 40)
        const titleTop = coverSubtitleText ? Math.max(132, Math.round(238 - tm.height / 2)) : Math.max(156, Math.round(270 - tm.height / 2))
        elements = [
          rect(72, 96, 856, 366, tokens.surfaceColor, { radius: 16, outlineColor: tokens.borderColor }),
          rect(72, 96, 856, 6, tokens.badgeFill),
          textBox(124, titleTop, 752, tm.height, [
            { text: coverTitleText || titleText, size: tm.fontSize, color: tokens.textOnCard, bold: true, align: 'center' },
          ], { textType: 'title', defaultColor: tokens.textOnCard, lineHeight: 1.2 }),
          ...(coverSubtitleText
            ? [
                textBox(152, titleTop + tm.height + 12, 696, Math.max(60, 444 - (titleTop + tm.height + 12)), [
                  { text: coverSubtitleText, size: 19, color: tokens.mutedOnCard, align: 'center' },
                ], { textType: 'subtitle', defaultColor: tokens.mutedOnCard, lineHeight: 1.4 }),
              ]
            : []),
          ...coverReferenceElements(),
        ]
      }
      break
    }

    case 'title-content': {
      if (items.length === 0 && hasRealContent) {
        if (!hasRealText && outline.imageSrc) {
          elements = [
            rect(60, 72, 880, 396, tokens.surfaceColor, { radius: 14, outlineColor: tokens.borderColor }),
            imageElement(outline.imageSrc, 84, 92, 832, 356, 10),
            ...coverReferenceElements(),
          ]
        }
        else if (outline.imageSrc) {
          const tm = coverTitleMetrics(448, 34)
          const titleTop = coverSubtitleText ? Math.max(122, Math.round(234 - tm.height / 2)) : Math.max(146, Math.round(270 - tm.height / 2))
          elements = [
            rect(60, 96, 512, 374, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
            rect(60, 96, 512, 6, tokens.badgeFill),
            textBox(92, titleTop, 448, tm.height, [
              { text: coverTitleText || titleText, size: tm.fontSize, color: tokens.textOnCard, bold: true },
            ], { textType: 'title', defaultColor: tokens.textOnCard, lineHeight: 1.2 }),
            ...(coverSubtitleText
              ? [
                  textBox(92, titleTop + tm.height + 12, 448, Math.max(60, 452 - (titleTop + tm.height + 12)), [
                    { text: coverSubtitleText, size: 18, color: tokens.mutedOnCard },
                  ], { textType: 'subtitle', defaultColor: tokens.mutedOnCard, lineHeight: 1.4 }),
                ]
              : []),
            rect(596, 96, 344, 374, tokens.visualBg, { radius: 12, outlineColor: tokens.borderColor }),
            imageElement(outline.imageSrc, 608, 108, 320, 350, 10),
            ...coverReferenceElements(),
          ]
        }
        else {
          const tm = coverTitleMetrics(784, 38)
          const titleTop = coverSubtitleText ? Math.max(132, Math.round(238 - tm.height / 2)) : Math.max(158, Math.round(270 - tm.height / 2))
          elements = [
            rect(60, 100, 880, 364, tokens.surfaceColor, { radius: 14, outlineColor: tokens.borderColor }),
            rect(60, 100, 8, 364, tokens.badgeFill),
            textBox(108, titleTop, 784, tm.height, [
              { text: coverTitleText || titleText, size: tm.fontSize, color: tokens.textOnCard, bold: true },
            ], { textType: 'title', defaultColor: tokens.textOnCard, lineHeight: 1.2 }),
            ...(coverSubtitleText
              ? [
                  textBox(108, titleTop + tm.height + 12, 784, Math.max(60, 446 - (titleTop + tm.height + 12)), [
                    { text: coverSubtitleText, size: 20, color: tokens.mutedOnCard },
                  ], { textType: 'subtitle', defaultColor: tokens.mutedOnCard, lineHeight: 1.4 }),
                ]
              : []),
            ...coverReferenceElements(),
          ]
        }
        break
      }
      elements = [...headerElements(titleText, undefined, subtitleText)]
      if (outline.imageSrc) {
        elements.push(
          rect(60, 128, 556, 374, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
          textBox(88, 154, 500, 322, bulletParagraphs(items, 18, tokens.textOnCard), {
            defaultColor: tokens.textOnCard,
            lineHeight: items.length > 4 ? 1.55 : 1.9,
            textType: 'content',
          }),
          rect(636, 128, 304, 374, tokens.visualBg, { radius: 12, outlineColor: tokens.borderColor }),
          imageElement(outline.imageSrc, 646, 138, 284, 354, 10),
        )
      }
      else {
        elements.push(
          rect(60, 128, 880, 374, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
          textBox(96, 156, 808, 318, bulletParagraphs(items, 20, tokens.textOnCard), {
            defaultColor: tokens.textOnCard,
            lineHeight: items.length > 4 ? 1.55 : 1.95,
            textType: 'content',
          }),
        )
      }
      break
    }

    case 'two-columns': {
      const mid = Math.max(1, Math.ceil(items.length / 2))
      const leftItems = items.slice(0, mid)
      const rightItems = items.slice(mid)
      const cols = [
        {
          left: 60,
          heading: leftItems.length === 1 && leftItems[0].body ? leftItems[0].heading : tr('Column One'),
          paragraphs: leftItems.length === 1 && leftItems[0].body
            ? itemBodyParagraphs(leftItems[0], 17, tokens.textOnCard, tr('Add supporting points and details for this column.'))
            : bulletParagraphs(leftItems, 17, tokens.textOnCard),
          accent: tokens.badgeFill,
          accentText: tokens.accentOnCard,
        },
        {
          left: 516,
          heading: rightItems.length === 1 && rightItems[0].body ? rightItems[0].heading : tr('Column Two'),
          paragraphs: rightItems.length === 1 && rightItems[0].body
            ? itemBodyParagraphs(rightItems[0], 17, tokens.textOnCard, tr('Add supporting points and details for this column.'))
            : bulletParagraphs(rightItems.length ? rightItems : [{ heading: tr('Add supporting points and details for this column.'), body: '' }], 17, tokens.textOnCard),
          accent: tokens.secondaryBadgeFill,
          accentText: tokens.secondaryOnCard,
        },
      ]
      elements = [
        ...headerElements(titleText, outline.imageSrc, subtitleText),
        ...cols.flatMap(col => [
          rect(col.left, 130, 424, 372, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
          rect(col.left, 130, 424, 6, col.accent),
          textBox(col.left + 28, 158, 368, 42, [
            { text: col.heading, size: 21, color: col.accentText, bold: true },
          ], { defaultColor: col.accentText, textType: 'itemTitle' }),
          textBox(col.left + 28, 210, 368, 266, col.paragraphs, {
            defaultColor: tokens.textOnCard,
            lineHeight: 1.55,
            textType: 'item',
          }),
        ]),
      ]
      break
    }

    case 'three-cards': {
      const cards = bucketItems(items, 3, idx => ({
        heading: `${tr('Card Title')} ${idx + 1}`,
        body: tr('Concise description for this key pillar.'),
      }))
      elements = [
        ...headerElements(titleText, outline.imageSrc, subtitleText),
        ...cards.flatMap((card, idx) => {
          const left = 60 + idx * 302
          return [
            rect(left, 134, 276, 368, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
            circle(left + 24, 160, 38, tokens.badgeFill, { label: `0${idx + 1}`, labelSize: 14, labelColor: tokens.badgeText }),
            textBox(left + 24, 214, 228, 54, [
              { text: card.heading, size: 19, color: tokens.textOnCard, bold: true },
            ], { defaultColor: tokens.textOnCard, lineHeight: 1.25, textType: 'itemTitle' }),
            textBox(left + 24, 276, 228, 198, itemBodyParagraphs(card, 15, tokens.mutedOnCard, tr('Concise description for this key pillar.')), {
              defaultColor: tokens.mutedOnCard,
              lineHeight: 1.5,
              textType: 'item',
            }),
          ]
        }),
      ]
      break
    }

    case 'bento-grid': {
      const cells = bucketItems(items, 4, idx => ({
        heading: idx === 0 ? tr('Highlight') : `${tr('Card Title')} ${idx + 1}`,
        body: idx === 0 ? tr('Key takeaway or primary highlight') : tr('Short description'),
      }))
      elements = [
        ...headerElements(titleText, undefined, subtitleText),
        // Hero left card
        rect(60, 128, 392, 378, tokens.surfaceColor, { radius: 14, outlineColor: tokens.borderColor }),
        rect(60, 128, 392, 6, tokens.badgeFill),
        ...(outline.imageSrc
          ? [
              imageElement(outline.imageSrc, 80, 150, 352, 168, 10),
              textBox(84, 332, 344, 42, [
                { text: cells[0].heading, size: 20, color: tokens.accentOnCard, bold: true },
              ], { defaultColor: tokens.accentOnCard, lineHeight: 1.2, textType: 'itemTitle' }),
              textBox(84, 378, 344, 110, itemBodyParagraphs(cells[0], 14, tokens.textOnCard, tr('Key takeaway or primary highlight')), {
                defaultColor: tokens.textOnCard,
                lineHeight: 1.45,
                textType: 'item',
              }),
            ]
          : [
              ...iconBadge('sparkles', 86, 156, 44, tokens.badgeFill, tokens.badgeText),
              textBox(86, 216, 340, 60, [
                { text: cells[0].heading, size: 24, color: tokens.accentOnCard, bold: true },
              ], { defaultColor: tokens.accentOnCard, lineHeight: 1.2, textType: 'itemTitle' }),
              textBox(86, 286, 340, 194, itemBodyParagraphs(cells[0], 16, tokens.textOnCard, tr('Key takeaway or primary highlight')), {
                defaultColor: tokens.textOnCard,
                lineHeight: 1.55,
                textType: 'item',
              }),
            ]),
        // Wide top-right card
        rect(472, 128, 468, 178, tokens.surfaceColor, { radius: 14, outlineColor: tokens.borderColor }),
        ...iconBadge('trending', 496, 150, 38, tokens.secondaryBadgeFill, tokens.secondaryBadgeText),
        textBox(548, 152, 368, 38, [
          { text: cells[1].heading, size: 18, color: tokens.textOnCard, bold: true },
        ], { defaultColor: tokens.textOnCard, lineHeight: 1.2, textType: 'itemTitle' }),
        textBox(496, 202, 420, 88, itemBodyParagraphs(cells[1], 15, tokens.mutedOnCard, tr('Concise description for this key pillar.')), {
          defaultColor: tokens.mutedOnCard,
          lineHeight: 1.45,
          textType: 'item',
        }),
        // Bottom-right compact left card
        rect(472, 326, 224, 180, tokens.surfaceColor, { radius: 14, outlineColor: tokens.borderColor }),
        ...iconBadge('target', 492, 346, 34, tokens.badgeFill, tokens.badgeText),
        textBox(492, 390, 184, 38, [
          { text: cells[2].heading, size: 16, color: tokens.textOnCard, bold: true },
        ], { defaultColor: tokens.textOnCard, lineHeight: 1.2, textType: 'itemTitle' }),
        textBox(492, 432, 184, 62, itemBodyParagraphs(cells[2], 14, tokens.mutedOnCard, tr('Short description')), {
          defaultColor: tokens.mutedOnCard,
          lineHeight: 1.4,
          textType: 'item',
        }),
        // Bottom-right compact right card
        rect(716, 326, 224, 180, tokens.surfaceColor, { radius: 14, outlineColor: tokens.borderColor }),
        ...iconBadge('bolt', 736, 346, 34, tokens.secondaryBadgeFill, tokens.secondaryBadgeText),
        textBox(736, 390, 184, 38, [
          { text: cells[3].heading, size: 16, color: tokens.textOnCard, bold: true },
        ], { defaultColor: tokens.textOnCard, lineHeight: 1.2, textType: 'itemTitle' }),
        textBox(736, 432, 184, 62, itemBodyParagraphs(cells[3], 14, tokens.mutedOnCard, tr('Short description')), {
          defaultColor: tokens.mutedOnCard,
          lineHeight: 1.4,
          textType: 'item',
        }),
      ]
      break
    }

    case 'process-steps': {
      const steps = bucketItems(items, 4, idx => ({
        heading: `${tr('Step Title')} ${idx + 1}`,
        body: tr('Short description'),
      }))
      elements = [
        ...headerElements(titleText, outline.imageSrc, subtitleText),
        rect(110, 198, 780, 4, tokens.borderColor),
        ...steps.flatMap((step, idx) => {
          const left = 60 + idx * 226
          return [
            circle(left + 76, 174, 50, tokens.badgeFill, { label: `0${idx + 1}`, labelSize: 16, labelColor: tokens.badgeText }),
            rect(left, 246, 202, 236, tokens.surfaceColor, { radius: 10, outlineColor: tokens.borderColor }),
            textBox(left + 14, 268, 174, 48, [
              { text: step.heading, size: 17, color: tokens.textOnCard, bold: true, align: 'center' },
            ], { defaultColor: tokens.textOnCard, lineHeight: 1.25, textType: 'itemTitle' }),
            textBox(left + 14, 324, 174, 140, itemBodyParagraphs(step, 14, tokens.mutedOnCard, tr('Short description'), 'center'), {
              defaultColor: tokens.mutedOnCard,
              lineHeight: 1.45,
              textType: 'item',
            }),
          ]
        }),
      ]
      break
    }

    case 'key-metrics': {
      const kpis = bucketItems(items, 3, idx => ({
        heading: `${tr('Key Metric')} ${idx + 1}`,
        body: tr('Short description'),
      }))
      const fallbackNums = ['42%', '3.2x', '98%']
      elements = [
        ...headerElements(titleText, outline.imageSrc, subtitleText),
        ...kpis.flatMap((kpi, idx) => {
          const left = 60 + idx * 302
          const accent = idx % 2 === 0 ? tokens.accentOnCard : tokens.secondaryOnCard
          const metricVal = extractMetricToken(kpi, fallbackNums[idx])
          return [
            rect(left, 146, 276, 336, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
            textBox(left + 20, 180, 236, 76, [
              { text: metricVal, size: metricVal.length > 5 ? 36 : 48, color: accent, bold: true, align: 'center' },
            ], { defaultColor: accent, lineHeight: 1.1 }),
            rect(left + 108, 268, 60, 4, tokens.badgeFill, { radius: 2 }),
            textBox(left + 20, 286, 236, 52, [
              { text: kpi.heading, size: 17, color: tokens.textOnCard, bold: true, align: 'center' },
            ], { defaultColor: tokens.textOnCard, lineHeight: 1.25, textType: 'itemTitle' }),
            textBox(left + 20, 344, 236, 114, itemBodyParagraphs(kpi, 14, tokens.mutedOnCard, tr('Short description'), 'center'), {
              defaultColor: tokens.mutedOnCard,
              lineHeight: 1.45,
              textType: 'item',
            }),
          ]
        }),
      ]
      break
    }

    case 'comparison-matrix': {
      // Populate table honestly from real slide items without fabricating status labels or dropping items 5+
      const sourceItems = items.length
        ? items
        : [
            { heading: `${tr('Key topic')} 1`, body: tr('Short description') },
            { heading: `${tr('Key topic')} 2`, body: tr('Short description') },
            { heading: `${tr('Key topic')} 3`, body: tr('Short description') },
          ]
      const parsedParts = sourceItems.map(item => {
        const lines = itemBodyLines(item)
        const parts = lines.length > 1
          ? lines
          : (item.body ? item.body.split(' · ').map(s => s.trim()).filter(Boolean) : [])
        return { heading: item.heading, parts }
      })
      const maxValueCols = Math.min(3, Math.max(1, ...parsedParts.map(p => p.parts.length)))
      const headers = maxValueCols === 1
        ? [tr('Feature'), tr('Key Findings')]
        : [tr('Feature'), ...Array.from({ length: maxValueCols }, (_, i) => [tr('Option A'), tr('Option B'), tr('Option C')][i] || `${tr('Key topic')} ${i + 1}`)]
      const rowsData = parsedParts.map(({ heading, parts }) => {
        if (maxValueCols === 1) {
          return [heading, parts[0] || '—']
        }
        return [
          heading,
          ...Array.from({ length: maxValueCols }, (_, ci) => {
            if (ci === maxValueCols - 1 && parts.length > maxValueCols) {
              return parts.slice(ci).join(' · ')
            }
            return parts[ci] || '—'
          }),
        ]
      })
      elements = [
        ...headerElements(titleText, outline.imageSrc, subtitleText),
        buildComparisonTable(f, headers, rowsData, 60, 128, 880, 386),
      ]
      break
    }

    case 'quadrant-matrix': {
      const quads = bucketItems(items, 4, idx => ({
        heading: [tr('Quick Wins'), tr('Major Projects'), tr('Fill-Ins'), tr('Reconsider')][idx],
        body: tr('Concise description for this key pillar.'),
      }))
      const coords = [
        { left: 76, top: 138, accent: tokens.badgeFill, titleColor: tokens.accentOnCard },
        { left: 516, top: 138, accent: tokens.secondaryBadgeFill, titleColor: tokens.secondaryOnCard },
        { left: 76, top: 330, accent: tokens.secondaryBadgeFill, titleColor: tokens.secondaryOnCard },
        { left: 516, top: 330, accent: tokens.badgeFill, titleColor: tokens.accentOnCard },
      ]
      elements = [
        ...headerElements(titleText, outline.imageSrc, subtitleText),
        textBox(390, 104, 220, 26, [
          { text: tr('High Impact'), size: 14, color: tokens.accentOnBg, bold: true, align: 'center' },
        ], { defaultColor: tokens.accentOnBg, lineHeight: 1.15 }),
        rect(499, 134, 2, 364, tokens.borderColor),
        rect(76, 315, 848, 2, tokens.borderColor),
        ...quads.flatMap((q, idx) => {
          const c = coords[idx]
          return [
            rect(c.left, c.top, 408, 162, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
            rect(c.left, c.top, 6, 162, c.accent),
            textBox(c.left + 22, c.top + 16, 366, 38, [
              { text: q.heading, size: 18, color: c.titleColor, bold: true },
            ], { defaultColor: c.titleColor, lineHeight: 1.2, textType: 'itemTitle' }),
            textBox(c.left + 22, c.top + 60, 366, 88, itemBodyParagraphs(q, 14, tokens.textOnCard, tr('Concise description for this key pillar.')), {
              defaultColor: tokens.textOnCard,
              lineHeight: 1.45,
              textType: 'item',
            }),
          ]
        }),
        textBox(76, 504, 240, 26, [
          { text: tr('Low Effort'), size: 14, color: tokens.mutedOnBg, bold: true, align: 'left' },
        ], { defaultColor: tokens.mutedOnBg, lineHeight: 1.15 }),
        textBox(684, 504, 240, 26, [
          { text: tr('High Effort'), size: 14, color: tokens.mutedOnBg, bold: true, align: 'right' },
        ], { defaultColor: tokens.mutedOnBg, lineHeight: 1.15 }),
      ]
      break
    }

    case 'funnel-flow': {
      const stages = bucketItems(items, 4, idx => ({
        heading: [tr('Awareness'), tr('Consideration'), tr('Evaluation'), tr('Conversion')][idx],
        body: tr('Short description'),
      }))
      const stageColors = buildStageFills(tokens, 4)
      const widths: Array<[number, number]> = [[360, 312], [308, 260], [256, 208], [204, 156]]
      elements = [
        ...headerElements(titleText, outline.imageSrc, subtitleText),
        ...stages.flatMap((st, idx) => {
          const y = 132 + idx * 94
          const [wTop, wBot] = widths[idx]
          const stageLeft = Math.round(240 - wTop / 2)
          const sc = stageColors[idx]
          const sw = sx(wTop)
          const sh = sy(76)
          const trapEl: PPTShapeElement = {
            type: 'shape',
            id: nextId('lfn'),
            left: sx(stageLeft),
            top: sy(y),
            width: sw,
            height: sh,
            rotate: 0,
            viewBox: [sw, sh],
            path: trapezoidPath(sw, sx(wBot), sh),
            fill: sc.fill,
            fixedRatio: false,
            text: {
              content: `<p style="text-align: center;"><span style="font-size: ${fs(14)}px; color: ${sc.text};${tokens.fontStyle}"><strong>0${idx + 1} · ${escapeHtml(st.heading.slice(0, 22))}</strong></span></p>`,
              defaultFontName: tokens.fontName,
              defaultColor: sc.text,
              align: 'middle',
              lineHeight: 1.2,
              inset: [6, 10, 6, 10],
            },
          }
          const lineStartX = stageLeft + wTop - Math.round((wTop - wBot) / 4)
          return [
            trapEl,
            rect(lineStartX, y + 37, Math.max(12, 456 - lineStartX), 2, tokens.borderColor),
            rect(456, y, 484, 76, tokens.surfaceColor, { radius: 10, outlineColor: tokens.borderColor }),
            rect(456, y, 6, 76, sc.fill),
            textBox(476, y + 10, 444, 28, [
              { text: st.heading, size: 16, color: tokens.textOnCard, bold: true },
            ], { defaultColor: tokens.textOnCard, textType: 'itemTitle', lineHeight: 1.2 }),
            textBox(476, y + 38, 444, 30, itemBodyParagraphs(st, 14, tokens.mutedOnCard, tr('Short description')), {
              defaultColor: tokens.mutedOnCard,
              textType: 'item',
              lineHeight: 1.3,
            }),
          ]
        }),
      ]
      break
    }

    case 'horizontal-roadmap': {
      const milestones = bucketItems(items, 4, idx => ({
        heading: `${tr('Milestone')} ${idx + 1}`,
        body: tr('Concise description for this key pillar.'),
      }))
      const centers = [170, 390, 610, 830]
      const cardLefts = [60, 230, 480, 620]
      elements = [
        ...headerElements(titleText, outline.imageSrc, subtitleText),
        rect(170, 314, 660, 4, tokens.badgeFill, { radius: 2 }),
        ...milestones.flatMap((m, idx) => {
          const cx = centers[idx]
          const cardLeft = cardLefts[idx]
          const isTop = idx % 2 === 0
          const cardTop = isTop ? 128 : 362
          const stemTop = isTop ? 272 : 338
          const accent = idx % 2 === 0 ? tokens.badgeFill : tokens.secondaryBadgeFill
          const accentText = idx % 2 === 0 ? tokens.badgeText : tokens.secondaryBadgeText
          return [
            rect(cx - 1, stemTop, 2, 24, tokens.borderColor),
            circle(cx - 22, 294, 44, accent, { label: `Q${idx + 1}`, labelSize: 15, labelColor: accentText }),
            rect(cardLeft, cardTop, 320, 144, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
            rect(cardLeft, cardTop, 320, 5, accent),
            textBox(cardLeft + 18, cardTop + 16, 284, 36, [
              { text: m.heading, size: 17, color: tokens.textOnCard, bold: true },
            ], { defaultColor: tokens.textOnCard, lineHeight: 1.2, textType: 'itemTitle' }),
            textBox(cardLeft + 18, cardTop + 56, 284, 74, itemBodyParagraphs(m, 14, tokens.mutedOnCard, tr('Concise description for this key pillar.')), {
              defaultColor: tokens.mutedOnCard,
              lineHeight: 1.45,
              textType: 'item',
            }),
          ]
        }),
      ]
      break
    }

    case 'kpi-chart-split': {
      const kpis = bucketItems(items, 2, idx => ({
        heading: `${tr('Key Metric')} ${idx + 1}`,
        body: tr('Short description'),
      }))
      const chartSource = items.length >= 2 ? items.slice(0, 5) : [
        { heading: 'Q1', body: '42' },
        { heading: 'Q2', body: '58' },
        { heading: 'Q3', body: '74' },
        { heading: 'Q4', body: '91' },
      ]
      const labels = chartSource.map((it, idx) => it.heading.slice(0, 14) || `Q${idx + 1}`)
      const values = chartSource.map((it, idx) => extractNumberValue(it, 40 + idx * 16))
      elements = [
        ...headerElements(titleText, outline.imageSrc, subtitleText),
        rect(60, 128, 310, 180, tokens.surfaceColor, { radius: 14, outlineColor: tokens.borderColor }),
        textBox(84, 148, 262, 60, [
          { text: extractMetricToken(kpis[0], '+42%'), size: 40, color: tokens.accentOnCard, bold: true },
        ], { defaultColor: tokens.accentOnCard, lineHeight: 1.1 }),
        textBox(84, 212, 262, 34, [
          { text: kpis[0].heading, size: 17, color: tokens.textOnCard, bold: true },
        ], { defaultColor: tokens.textOnCard, textType: 'itemTitle' }),
        textBox(84, 248, 262, 46, itemBodyParagraphs(kpis[0], 14, tokens.mutedOnCard, tr('Short description')), {
          defaultColor: tokens.mutedOnCard,
          lineHeight: 1.4,
          textType: 'item',
        }),
        rect(60, 326, 310, 180, tokens.surfaceColor, { radius: 14, outlineColor: tokens.borderColor }),
        textBox(84, 346, 262, 60, [
          { text: extractMetricToken(kpis[1], '3.2x'), size: 40, color: tokens.secondaryOnCard, bold: true },
        ], { defaultColor: tokens.secondaryOnCard, lineHeight: 1.1 }),
        textBox(84, 410, 262, 34, [
          { text: kpis[1].heading, size: 17, color: tokens.textOnCard, bold: true },
        ], { defaultColor: tokens.textOnCard, textType: 'itemTitle' }),
        textBox(84, 446, 262, 46, itemBodyParagraphs(kpis[1], 14, tokens.mutedOnCard, tr('Short description')), {
          defaultColor: tokens.mutedOnCard,
          lineHeight: 1.4,
          textType: 'item',
        }),
        rect(392, 128, 548, 378, tokens.surfaceColor, { radius: 14, outlineColor: tokens.borderColor }),
        textBox(416, 146, 500, 32, [
          { text: tr('Performance'), size: 16, color: tokens.textOnCard, bold: true },
        ], { defaultColor: tokens.textOnCard }),
        buildChartWidget(f, labels, values, tr('Performance'), 412, 186, 508, 304),
      ]
      break
    }

    case 'assertion-evidence': {
      const mid = Math.max(1, Math.ceil(items.length / 2))
      const leftProof = items.slice(0, mid)
      const rightProof = items.slice(mid)
      const takeawayText = outline.references?.[0]
        || `${tr('Source & Takeaway')}: ${tr('Highlight the main takeaway for your audience')}`
      const headerWidth = outline.imageSrc ? 730 : 880
      elements = [
        ...(subtitleText
          ? [
              textBox(60, 22, headerWidth, 42, [
                { text: titleText, size: 24, color: tokens.textOnBg, bold: true },
              ], { textType: 'title', lineHeight: 1.15 }),
              textBox(60, 66, headerWidth, 26, [
                { text: subtitleText, size: 14, color: tokens.mutedOnBg },
              ], { textType: 'subtitle', defaultColor: tokens.mutedOnBg, lineHeight: 1.25 }),
            ]
          : [
              textBox(60, 34, headerWidth, 68, [
                { text: titleText, size: 25, color: tokens.textOnBg, bold: true },
              ], { textType: 'title', lineHeight: 1.22 }),
            ]),
        ...(outline.imageSrc ? [imageElement(outline.imageSrc, 812, 26, 128, 72, 8)] : []),
        rect(60, 108, 880, 3, tokens.badgeFill, { radius: 1.5 }),
        ...[
          {
            left: 60,
            eyebrow: leftProof.length === 1 && leftProof[0].body ? leftProof[0].heading : `${tr('Supporting Evidence')} 1`,
            bodyLines: leftProof.length === 1 && leftProof[0].body
              ? itemBodyParagraphs(leftProof[0], 16, tokens.textOnCard, tr('Support with concise evidence or details'))
              : bulletParagraphs(leftProof, 16, tokens.textOnCard),
            accent: tokens.accentOnCard,
            bar: tokens.badgeFill,
          },
          {
            left: 514,
            eyebrow: rightProof.length === 1 && rightProof[0].body ? rightProof[0].heading : `${tr('Supporting Evidence')} 2`,
            bodyLines: rightProof.length === 1 && rightProof[0].body
              ? itemBodyParagraphs(rightProof[0], 16, tokens.textOnCard, tr('Support with concise evidence or details'))
              : bulletParagraphs(rightProof.length ? rightProof : [{ heading: tr('Support with concise evidence or details'), body: '' }], 16, tokens.textOnCard),
            accent: tokens.secondaryOnCard,
            bar: tokens.secondaryBadgeFill,
          },
        ].flatMap(col => [
          rect(col.left, 128, 426, 308, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
          rect(col.left, 128, 426, 5, col.bar),
          textBox(col.left + 24, 148, 378, 32, [
            { text: col.eyebrow, size: 15, color: col.accent, bold: true },
          ], { defaultColor: col.accent, textType: 'itemTitle' }),
          textBox(col.left + 24, 188, 378, 228, col.bodyLines, {
            defaultColor: tokens.textOnCard,
            lineHeight: 1.65,
            textType: 'item',
          }),
        ]),
        rect(60, 454, 880, 58, tokens.surfaceColor, { radius: 10, outlineColor: tokens.borderColor }),
        rect(60, 454, 6, 58, tokens.badgeFill),
        textBox(82, 466, 840, 34, [
          { text: takeawayText, size: 14, color: tokens.textOnCard, bold: true },
        ], { defaultColor: tokens.textOnCard, textType: 'footer', lineHeight: 1.35 }),
      ]
      break
    }

    case 'academic-references': {
      const mid = Math.max(1, Math.ceil(items.length / 2))
      const leftFindings = items.slice(0, mid)
      const rightFindings = items.slice(mid)
      const refLines = outline.references?.length
        ? outline.references.slice(0, 2)
        : [`1. ${tr('Author et al. (2025). Study title. Journal Name.')}`]
      elements = [
        ...headerElements(titleText, outline.imageSrc, subtitleText),
        ...[
          {
            left: 60,
            heading: leftFindings.length === 1 && leftFindings[0].body ? leftFindings[0].heading : `${tr('Key Findings')} 1`,
            lines: leftFindings.length === 1 && leftFindings[0].body
              ? itemBodyParagraphs(leftFindings[0], 15, tokens.textOnCard, tr('Support with concise evidence or details'))
              : bulletParagraphs(leftFindings, 15, tokens.textOnCard),
            accent: tokens.accentOnCard,
          },
          {
            left: 514,
            heading: rightFindings.length === 1 && rightFindings[0].body ? rightFindings[0].heading : `${tr('Key Findings')} 2`,
            lines: rightFindings.length === 1 && rightFindings[0].body
              ? itemBodyParagraphs(rightFindings[0], 15, tokens.textOnCard, tr('Support with concise evidence or details'))
              : bulletParagraphs(rightFindings.length ? rightFindings : [{ heading: tr('Support with concise evidence or details'), body: '' }], 15, tokens.textOnCard),
            accent: tokens.secondaryOnCard,
          },
        ].flatMap(col => [
          rect(col.left, 124, 426, 274, tokens.surfaceColor, { radius: 10, outlineColor: tokens.borderColor }),
          textBox(col.left + 24, 144, 378, 34, [
            { text: col.heading, size: 18, color: col.accent, bold: true },
          ], { defaultColor: col.accent, textType: 'itemTitle' }),
          textBox(col.left + 24, 186, 378, 194, col.lines, {
            defaultColor: tokens.textOnCard,
            lineHeight: 1.6,
            textType: 'item',
          }),
        ]),
        rect(60, 412, 880, 2, tokens.borderColor),
        textBox(60, 422, 880, 110, [
          { text: `${tr('References')}:`, size: 14, color: tokens.accentOnBg, bold: true },
          ...refLines.map(r => ({ text: r, size: 14, color: tokens.mutedOnBg })),
        ], { defaultColor: tokens.mutedOnBg, lineHeight: 1.45, textType: 'footer' }),
      ]
      break
    }

    case 'visual-left': {
      const titleOnly = items.length === 0 && hasRealContent
      const tm = coverTitleMetrics(428, 34)
      const titleTop = coverSubtitleText ? Math.max(108, Math.round(234 - tm.height / 2)) : Math.max(136, Math.round(268 - tm.height / 2))
      elements = [
        ...(outline.imageSrc
          ? [
              rect(60, 62, 412, 408, tokens.visualBg, { radius: 14, outlineColor: tokens.borderColor }),
              imageElement(outline.imageSrc, 72, 74, 388, 384, 12),
            ]
          : [
              rect(60, 62, 412, 408, tokens.visualBg, { radius: 14, outlineColor: tokens.borderColor }),
              rect(196, 212, 140, 88, tokens.surfaceColor, { radius: 10, outlineColor: tokens.borderColor }),
              textBox(196, 240, 140, 34, [
                { text: tr('Visual'), size: 16, color: tokens.visualText, bold: true, align: 'center' },
              ], { defaultColor: tokens.visualText, lineHeight: 1.2 }),
            ]),
        ...(titleOnly
          ? (hasRealText
              ? [
                  rect(512, titleTop - 22, 56, 5, tokens.badgeFill, { radius: 2.5 }),
                  textBox(512, titleTop, 428, tm.height, [
                    { text: coverTitleText || titleText, size: tm.fontSize, color: tokens.textOnBg, bold: true },
                  ], { textType: 'title', lineHeight: 1.2 }),
                  ...(coverSubtitleText
                    ? [
                        textBox(512, titleTop + tm.height + 12, 428, Math.max(60, 466 - (titleTop + tm.height + 12)), [
                          { text: coverSubtitleText, size: 18, color: tokens.mutedOnBg },
                        ], { textType: 'subtitle', defaultColor: tokens.mutedOnBg, lineHeight: 1.4 }),
                      ]
                    : []),
                  ...coverReferenceElements(),
                ]
              : coverReferenceElements())
          : [
              rect(512, 68, 56, 5, tokens.badgeFill, { radius: 2.5 }),
              textBox(512, 86, 428, subtitleText ? 54 : 64, [
                { text: titleText, size: 28, color: tokens.textOnBg, bold: true },
              ], { textType: 'title', lineHeight: 1.2 }),
              ...(subtitleText
                ? [
                    textBox(512, 144, 428, 30, [
                      { text: subtitleText, size: 14, color: tokens.mutedOnBg },
                    ], { textType: 'subtitle', defaultColor: tokens.mutedOnBg, lineHeight: 1.3 }),
                  ]
                : []),
              textBox(512, subtitleText ? 186 : 172, 428, subtitleText ? 304 : 316, bulletParagraphs(items, 17, tokens.textOnBg), {
                defaultColor: tokens.textOnBg,
                lineHeight: 1.75,
                textType: 'content',
              }),
            ]),
      ]
      break
    }

    case 'visual-right': {
      const titleOnly = items.length === 0 && hasRealContent
      const tm = coverTitleMetrics(428, 34)
      const titleTop = coverSubtitleText ? Math.max(108, Math.round(234 - tm.height / 2)) : Math.max(136, Math.round(268 - tm.height / 2))
      elements = [
        ...(titleOnly
          ? (hasRealText
              ? [
                  rect(60, titleTop - 22, 56, 5, tokens.badgeFill, { radius: 2.5 }),
                  textBox(60, titleTop, 428, tm.height, [
                    { text: coverTitleText || titleText, size: tm.fontSize, color: tokens.textOnBg, bold: true },
                  ], { textType: 'title', lineHeight: 1.2 }),
                  ...(coverSubtitleText
                    ? [
                        textBox(60, titleTop + tm.height + 12, 428, Math.max(60, 466 - (titleTop + tm.height + 12)), [
                          { text: coverSubtitleText, size: 18, color: tokens.mutedOnBg },
                        ], { textType: 'subtitle', defaultColor: tokens.mutedOnBg, lineHeight: 1.4 }),
                      ]
                    : []),
                  ...coverReferenceElements(),
                ]
              : coverReferenceElements())
          : [
              rect(60, 68, 56, 5, tokens.badgeFill, { radius: 2.5 }),
              textBox(60, 86, 428, subtitleText ? 54 : 64, [
                { text: titleText, size: 28, color: tokens.textOnBg, bold: true },
              ], { textType: 'title', lineHeight: 1.2 }),
              ...(subtitleText
                ? [
                    textBox(60, 144, 428, 30, [
                      { text: subtitleText, size: 14, color: tokens.mutedOnBg },
                    ], { textType: 'subtitle', defaultColor: tokens.mutedOnBg, lineHeight: 1.3 }),
                  ]
                : []),
              textBox(60, subtitleText ? 186 : 172, 428, subtitleText ? 304 : 316, bulletParagraphs(items, 17, tokens.textOnBg), {
                defaultColor: tokens.textOnBg,
                lineHeight: 1.75,
                textType: 'content',
              }),
            ]),
        ...(outline.imageSrc
          ? [
              rect(528, 62, 412, 408, tokens.visualBg, { radius: 14, outlineColor: tokens.borderColor }),
              imageElement(outline.imageSrc, 540, 74, 388, 384, 12),
            ]
          : [
              rect(528, 62, 412, 408, tokens.visualBg, { radius: 14, outlineColor: tokens.borderColor }),
              rect(664, 212, 140, 88, tokens.surfaceColor, { radius: 10, outlineColor: tokens.borderColor }),
              textBox(664, 240, 140, 34, [
                { text: tr('Visual'), size: 16, color: tokens.visualText, bold: true, align: 'center' },
              ], { defaultColor: tokens.visualText, lineHeight: 1.2 }),
            ]),
      ]
      break
    }

    case 'quote': {
      const quoteBody = items.length
        ? items.map(formatItemLine).join(' ')
        : (subtitleText || tr('Add a memorable quote or key insight that reinforces your message.'))
      const authorLine = subtitleText && items.length ? subtitleText : titleText
      elements = [
        rect(112, 134, 8, 294, tokens.badgeFill, { radius: 4 }),
        textBox(152, 114, 120, 74, [
          { text: '“', size: 72, color: tokens.accentOnBg, bold: true },
        ], { defaultColor: tokens.accentOnBg, lineHeight: 1 }),
        textBox(152, 184, 736, 178, [
          { text: quoteBody, size: quoteBody.length > 140 ? 22 : 28, color: tokens.textOnBg, italic: true },
        ], { defaultColor: tokens.textOnBg, lineHeight: 1.4, textType: 'content' }),
        textBox(152, 380, 620, 44, [
          { text: `— ${authorLine}`, size: 18, color: tokens.mutedOnBg, bold: true },
        ], { defaultColor: tokens.mutedOnBg, textType: 'title' }),
        ...(outline.imageSrc ? [imageElement(outline.imageSrc, 812, 38, 128, 72, 8)] : []),
      ]
      break
    }

    default: {
      // Fallback to title-content so every unknown layout ID still produces a clean, contrast-safe slide
      return reflowSlideToLayout(slide, 'title-content', theme, viewportSize, viewportRatio, { t: tr, outline })
    }
  }

  const preservedWatermarks: PPTElement[] = (outline.watermarks || []).map(el => {
    const cloned = JSON.parse(JSON.stringify(el)) as PPTElement
    cloned.id = nextId('watermark')
    delete cloned.groupId
    if (cloned.top < sy(510)) {
      cloned.top = sy(518)
    }
    if (cloned.type === 'text') {
      cloned.textType = 'footer'
      cloned.defaultColor = ensureContrast(cloned.defaultColor || tokens.mutedOnBg, tokens.bgHex, 4.5, tokens.mutedOnBg)
      cloned.content = ensureHtmlContrastOnBg(cloned.content, tokens.bgHex, tokens.mutedOnBg)
    }
    else if (cloned.type === 'shape' && cloned.text) {
      cloned.text.type = 'footer'
      cloned.text.defaultColor = ensureContrast(cloned.text.defaultColor || tokens.mutedOnBg, tokens.bgHex, 4.5, tokens.mutedOnBg)
      cloned.text.content = ensureHtmlContrastOnBg(cloned.text.content, tokens.bgHex, tokens.mutedOnBg)
    }
    return cloned
  })

  const preservedType: SlideType =
    slide.type === 'cover' || slide.type === 'transition' || slide.type === 'end'
      ? slide.type
      : slideType

  return {
    ...slide,
    type: preservedType,
    background: JSON.parse(JSON.stringify(tokens.baseBackground)),
    elements: [...elements, ...preservedWatermarks],
  }
}
