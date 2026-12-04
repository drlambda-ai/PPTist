import tinycolor from 'tinycolor2'
import type {
  PPTElement,
  PPTShapeElement,
  PPTTextElement,
  Slide,
  SlideBackground,
  SlideTheme,
  SlideType,
} from '@/types/slides'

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

const RECT_PATH = 'M 0 0 L 200 0 L 200 200 L 0 200 Z'
const CIRCLE_PATH = 'M 100 0 A 50 50 0 1 1 100 200 A 50 50 0 1 1 100 0 Z'

const roundedRectPath = (w: number, h: number, r: number) => {
  const radius = Math.min(r, w / 2, h / 2)
  return `M ${radius} 0 L ${w - radius} 0 Q ${w} 0 ${w} ${radius} L ${w} ${h - radius} Q ${w} ${h} ${w - radius} ${h} L ${radius} ${h} Q 0 ${h} 0 ${h - radius} L 0 ${radius} Q 0 0 ${radius} 0 Z`
}

const escapeHtml = (raw: string) =>
  raw.split('&').join('&amp;').split('<').join('&lt;').split('>').join('&gt;')

const hasInheritableBackground = (bg?: SlideBackground): bg is SlideBackground => {
  if (!bg) return false
  if (bg.type === 'solid') return Boolean(bg.color)
  if (bg.type === 'gradient') return Boolean(bg.gradient?.colors?.length)
  if (bg.type === 'image') return Boolean(bg.image?.src) && !bg.image?.imported
  return false
}

const resolveBgHex = (background: SlideBackground, fallbackBg: string) => {
  if (background.type === 'solid' && background.color && tinycolor(background.color).isValid()) {
    return tinycolor(background.color).toHexString()
  }
  if (background.type === 'gradient' && background.gradient?.colors?.[0]?.color) {
    const first = background.gradient.colors[0].color
    if (tinycolor(first).isValid()) return tinycolor(first).toHexString()
  }
  return tinycolor(fallbackBg).isValid() ? tinycolor(fallbackBg).toHexString() : '#ffffff'
}

const ensureContrast = (color: string, surface: string, minRatio = 4.5, fallback?: string): string => {
  const tc = tinycolor(color)
  const bg = tinycolor(surface)
  if (!tc.isValid() || !bg.isValid()) {
    return fallback || (bg.isDark() ? '#f8fafc' : '#1f2937')
  }
  if (tinycolor.readability(tc, bg) >= minRatio) return tc.toHexString()

  const darkSurface = bg.isDark()
  let adjusted = tc.clone()
  for (let step = 0; step < 10; step++) {
    adjusted = darkSurface ? adjusted.lighten(8) : adjusted.darken(8)
    if (tinycolor.readability(adjusted, bg) >= minRatio) return adjusted.toHexString()
  }
  if (fallback && tinycolor.readability(fallback, bg) >= minRatio) {
    return tinycolor(fallback).toHexString()
  }
  return tinycolor.mostReadable(bg, ['#ffffff', '#f8fafc', '#111827', '#1f2937']).toHexString()
}

export function buildThemeLayouts(
  theme: SlideTheme,
  currentBackground?: SlideBackground,
  options?: BuildThemeLayoutsOptions,
): ThemeLayoutItem[] {
  const tr = options?.t || ((key: string) => key)
  const W = options?.viewportSize || 1000
  const H = W * (options?.viewportRatio || 0.5625)
  const sx = (x: number) => Math.round(x * (W / 1000) * 10) / 10
  const sy = (y: number) => Math.round(y * (H / 562.5) * 10) / 10
  const fs = (px: number) => Math.max(11, Math.round(px * Math.min(W / 1000, H / 562.5)))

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

  const visualBg = isDark
    ? (bgTc.getLuminance() < 0.02 ? '#262b38' : bgTc.clone().lighten(13).toHexString())
    : tinycolor.mix(surfaceColor, primary, 10).darken(2).toHexString()

  const borderColor = isDark
    ? tinycolor(surfaceColor).lighten(10).toHexString()
    : tinycolor(surfaceColor).darken(9).toHexString()

  const textOnBg = ensureContrast(theme.fontColor || (isDark ? '#f8fafc' : '#1f2937'), bgHex, 4.5)
  const textOnCard = ensureContrast(textOnBg, surfaceColor, 4.5)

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
  const badgeText = (() => {
    const preferred = tinycolor.mostReadable(badgeFill, ['#ffffff', '#111827']).toHexString()
    if (tinycolor.readability(preferred, badgeFill) >= 4.5) return preferred
    return tinycolor.mostReadable(badgeFill, ['#ffffff', '#000000']).toHexString()
  })()
  const visualText = ensureContrast(mutedOnCard, visualBg, 4.5, textOnCard)

  const fontName = theme.fontName || ''
  const fontStyle = fontName ? ` font-family: ${fontName};` : ''

  let seq = 0
  const nextId = (prefix: string) => `${prefix}-${++seq}`

  const rect = (
    left: number,
    top: number,
    width: number,
    height: number,
    fill: string,
    opts?: { radius?: number; outlineColor?: string; outlineWidth?: number; opacity?: number },
  ): PPTShapeElement => {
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

  const circle = (
    left: number,
    top: number,
    size: number,
    fill: string,
    opts?: { opacity?: number; label?: string; labelSize?: number; labelColor?: string },
  ): PPTShapeElement => {
    const labelColor = opts?.labelColor || badgeText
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
              content: `<p style="text-align: center;"><span style="font-size: ${fs(opts.labelSize ?? 16)}px; color: ${labelColor};${fontStyle}"><strong>${escapeHtml(opts.label)}</strong></span></p>`,
              defaultFontName: fontName,
              defaultColor: labelColor,
              align: 'middle',
              lineHeight: 1.1,
              inset: [0, 0, 0, 0],
            },
          }
        : {}),
    }
  }

  const textBox = (
    left: number,
    top: number,
    width: number,
    height: number,
    paragraphs: Array<{ text: string; size: number; color: string; bold?: boolean; italic?: boolean; align?: 'left' | 'center' | 'right' }>,
    opts?: { defaultColor?: string; lineHeight?: number; textType?: PPTTextElement['textType']; vAlign?: PPTTextElement['vAlign'] },
  ): PPTTextElement => {
    const defaultColor = opts?.defaultColor || paragraphs[0]?.color || textOnBg
    const content = paragraphs.map(p => {
      const inner = escapeHtml(p.text)
      const styled = p.bold ? `<strong>${inner}</strong>` : (p.italic ? `<em>${inner}</em>` : inner)
      const alignAttr = p.align ? ` style="text-align: ${p.align};"` : ''
      return `<p${alignAttr}><span style="font-size: ${fs(p.size)}px; color: ${p.color};${fontStyle}">${styled}</span></p>`
    }).join('')

    return {
      type: 'text',
      id: nextId('ltx'),
      left: sx(left),
      top: sy(top),
      width: sx(width),
      height: sy(height),
      rotate: 0,
      defaultFontName: fontName,
      defaultColor,
      lineHeight: opts?.lineHeight ?? 1.35,
      content,
      ...(opts?.textType ? { textType: opts.textType } : {}),
      ...(opts?.vAlign ? { vAlign: opts.vAlign } : {}),
    }
  }

  const makeSlide = (id: string, nameKey: string, type: SlideType, elements: PPTElement[]): ThemeLayoutItem => ({
    id,
    nameKey,
    slide: {
      id: `layout-${id}`,
      type,
      background: JSON.parse(JSON.stringify(baseBackground)),
      elements,
    },
  })

  const headerElements = (titleText: string): PPTElement[] => [
    textBox(60, 40, 880, 52, [
      { text: titleText, size: 28, color: textOnBg, bold: true },
    ], { textType: 'title', lineHeight: 1.2 }),
    rect(60, 96, 64, 5, badgeFill, { radius: 2.5 }),
  ]

  // 1. Title Cover
  const titleCover = makeSlide('title-cover', 'Title Cover', 'cover', [
    rect(440, 174, 120, 6, badgeFill, { radius: 3 }),
    textBox(100, 198, 800, 112, [
      { text: tr('Presentation Title'), size: 46, color: textOnBg, bold: true, align: 'center' },
    ], { textType: 'title', lineHeight: 1.15 }),
    textBox(160, 326, 680, 56, [
      { text: tr('Add a subtitle or presenter name'), size: 20, color: mutedOnBg, align: 'center' },
    ], { textType: 'subtitle', lineHeight: 1.4 }),
  ])

  // 2. Section Divider
  const sectionDivider = makeSlide('section-divider', 'Section Divider', 'transition', [
    rect(0, 0, 18, 562.5, badgeFill),
    textBox(84, 152, 220, 84, [
      { text: '01', size: 56, color: accentOnBg, bold: true },
    ], { textType: 'partNumber', lineHeight: 1.1 }),
    rect(84, 244, 72, 5, badgeFill, { radius: 2.5 }),
    textBox(84, 268, 820, 74, [
      { text: tr('Section Title'), size: 40, color: textOnBg, bold: true },
    ], { textType: 'title', lineHeight: 1.2 }),
    textBox(84, 348, 720, 52, [
      { text: tr('Brief overview of this section'), size: 18, color: mutedOnBg },
    ], { textType: 'subtitle' }),
  ])

  // 3. Agenda / Outline
  const agenda = makeSlide('agenda', 'Agenda', 'contents', [
    ...headerElements(tr('Agenda')),
    ...[0, 1, 2, 3].flatMap(idx => {
      const y = 132 + idx * 96
      return [
        rect(60, y, 880, 78, surfaceColor, { radius: 10, outlineColor: borderColor }),
        circle(82, y + 18, 42, badgeFill, { label: `0${idx + 1}`, labelSize: 16, labelColor: badgeText }),
        textBox(144, y + 22, 760, 36, [
          { text: `${tr('Key topic')} ${idx + 1}`, size: 20, color: textOnCard, bold: true },
        ], { defaultColor: textOnCard, textType: 'item' }),
      ]
    }),
  ])

  // 4. Title & Content
  const titleContent = makeSlide('title-content', 'Title & Content', 'content', [
    ...headerElements(tr('Slide Title')),
    rect(60, 128, 880, 374, surfaceColor, { radius: 12, outlineColor: borderColor }),
    textBox(96, 160, 808, 310, [
      { text: `•  ${tr('Add your first key point here')}`, size: 20, color: textOnCard },
      { text: `•  ${tr('Support with concise evidence or details')}`, size: 20, color: textOnCard },
      { text: `•  ${tr('Highlight the main takeaway for your audience')}`, size: 20, color: textOnCard },
    ], { defaultColor: textOnCard, lineHeight: 2.1, textType: 'content' }),
  ])

  // 5. Two Columns
  const twoColumns = makeSlide('two-columns', 'Two Columns', 'content', [
    ...headerElements(tr('Slide Title')),
    ...[
      { left: 60, heading: tr('Column One'), accent: badgeFill, accentText: accentOnCard },
      { left: 516, heading: tr('Column Two'), accent: secondary, accentText: secondaryOnCard },
    ].flatMap(col => [
      rect(col.left, 130, 424, 372, surfaceColor, { radius: 12, outlineColor: borderColor }),
      rect(col.left, 130, 424, 6, col.accent),
      textBox(col.left + 28, 162, 368, 44, [
        { text: col.heading, size: 22, color: col.accentText, bold: true },
      ], { defaultColor: col.accentText, textType: 'itemTitle' }),
      textBox(col.left + 28, 218, 368, 252, [
        { text: tr('Add supporting points and details for this column.'), size: 17, color: textOnCard },
      ], { defaultColor: textOnCard, lineHeight: 1.6, textType: 'item' }),
    ]),
  ])

  // 6. Three Cards
  const threeCards = makeSlide('three-cards', 'Three Cards', 'content', [
    ...headerElements(tr('Slide Title')),
    ...[0, 1, 2].flatMap(idx => {
      const left = 60 + idx * 302
      return [
        rect(left, 134, 276, 368, surfaceColor, { radius: 12, outlineColor: borderColor }),
        circle(left + 24, 162, 38, badgeFill, { label: `0${idx + 1}`, labelSize: 14, labelColor: badgeText }),
        textBox(left + 24, 222, 228, 42, [
          { text: `${tr('Card Title')} ${idx + 1}`, size: 20, color: textOnCard, bold: true },
        ], { defaultColor: textOnCard, textType: 'itemTitle' }),
        textBox(left + 24, 274, 228, 198, [
          { text: tr('Concise description for this key pillar.'), size: 15, color: mutedOnCard },
        ], { defaultColor: mutedOnCard, lineHeight: 1.55, textType: 'item' }),
      ]
    }),
  ])

  // 7. Visual Left + Text Right
  const visualLeft = makeSlide('visual-left', 'Visual Left', 'content', [
    rect(60, 62, 412, 438, visualBg, { radius: 14, outlineColor: borderColor }),
    rect(196, 222, 140, 88, surfaceColor, { radius: 10, outlineColor: borderColor }),
    textBox(196, 250, 140, 34, [
      { text: tr('Visual'), size: 16, color: visualText, bold: true, align: 'center' },
    ], { defaultColor: visualText, lineHeight: 1.2 }),
    rect(512, 82, 56, 5, badgeFill, { radius: 2.5 }),
    textBox(512, 102, 428, 64, [
      { text: tr('Slide Title'), size: 30, color: textOnBg, bold: true },
    ], { textType: 'title', lineHeight: 1.2 }),
    textBox(512, 186, 428, 290, [
      { text: `•  ${tr('Add your first key point here')}`, size: 18, color: textOnBg },
      { text: `•  ${tr('Support with concise evidence or details')}`, size: 18, color: textOnBg },
      { text: `•  ${tr('Highlight the main takeaway for your audience')}`, size: 18, color: textOnBg },
    ], { defaultColor: textOnBg, lineHeight: 1.9, textType: 'content' }),
  ])

  // 8. Text Left + Visual Right
  const visualRight = makeSlide('visual-right', 'Visual Right', 'content', [
    rect(60, 82, 56, 5, badgeFill, { radius: 2.5 }),
    textBox(60, 102, 428, 64, [
      { text: tr('Slide Title'), size: 30, color: textOnBg, bold: true },
    ], { textType: 'title', lineHeight: 1.2 }),
    textBox(60, 186, 428, 290, [
      { text: `•  ${tr('Add your first key point here')}`, size: 18, color: textOnBg },
      { text: `•  ${tr('Support with concise evidence or details')}`, size: 18, color: textOnBg },
      { text: `•  ${tr('Highlight the main takeaway for your audience')}`, size: 18, color: textOnBg },
    ], { defaultColor: textOnBg, lineHeight: 1.9, textType: 'content' }),
    rect(528, 62, 412, 438, visualBg, { radius: 14, outlineColor: borderColor }),
    rect(664, 222, 140, 88, surfaceColor, { radius: 10, outlineColor: borderColor }),
    textBox(664, 250, 140, 34, [
      { text: tr('Visual'), size: 16, color: visualText, bold: true, align: 'center' },
    ], { defaultColor: visualText, lineHeight: 1.2 }),
  ])

  // 9. Key Metrics / KPI
  const keyMetrics = makeSlide('key-metrics', 'Key Metrics', 'content', [
    ...headerElements(tr('Key Metrics')),
    ...[
      { value: '42%', label: `${tr('Key Metric')} 1`, accent: accentOnCard },
      { value: '3.2x', label: `${tr('Key Metric')} 2`, accent: secondaryOnCard },
      { value: '98%', label: `${tr('Key Metric')} 3`, accent: accentOnCard },
    ].flatMap((kpi, idx) => {
      const left = 60 + idx * 302
      return [
        rect(left, 146, 276, 336, surfaceColor, { radius: 12, outlineColor: borderColor }),
        textBox(left + 24, 188, 228, 86, [
          { text: kpi.value, size: 52, color: kpi.accent, bold: true, align: 'center' },
        ], { defaultColor: kpi.accent, lineHeight: 1.1 }),
        rect(left + 108, 288, 60, 4, badgeFill, { radius: 2 }),
        textBox(left + 24, 310, 228, 40, [
          { text: kpi.label, size: 18, color: textOnCard, bold: true, align: 'center' },
        ], { defaultColor: textOnCard }),
        textBox(left + 24, 356, 228, 90, [
          { text: tr('Short description'), size: 14, color: mutedOnCard, align: 'center' },
        ], { defaultColor: mutedOnCard, lineHeight: 1.5 }),
      ]
    }),
  ])

  // 10. Quote / Highlight
  const quote = makeSlide('quote', 'Quote', 'content', [
    rect(112, 134, 8, 294, badgeFill, { radius: 4 }),
    textBox(152, 114, 120, 74, [
      { text: '“', size: 72, color: accentOnBg, bold: true },
    ], { defaultColor: accentOnBg, lineHeight: 1 }),
    textBox(152, 184, 736, 170, [
      { text: tr('Add a memorable quote or key insight that reinforces your message.'), size: 30, color: textOnBg, italic: true },
    ], { defaultColor: textOnBg, lineHeight: 1.45, textType: 'content' }),
    textBox(152, 378, 520, 44, [
      { text: `— ${tr('Author Name, Role')}`, size: 18, color: mutedOnBg, bold: true },
    ], { defaultColor: mutedOnBg }),
  ])

  // 11. 4-Step Process / Timeline
  const processSteps = makeSlide('process-steps', '4-Step Process', 'content', [
    ...headerElements(tr('4-Step Process')),
    rect(110, 198, 780, 4, borderColor),
    ...[0, 1, 2, 3].flatMap(idx => {
      const left = 60 + idx * 226
      return [
        circle(left + 76, 174, 50, badgeFill, { label: `0${idx + 1}`, labelSize: 16, labelColor: badgeText }),
        rect(left, 246, 202, 236, surfaceColor, { radius: 10, outlineColor: borderColor }),
        textBox(left + 16, 272, 170, 42, [
          { text: `${tr('Step Title')} ${idx + 1}`, size: 18, color: textOnCard, bold: true, align: 'center' },
        ], { defaultColor: textOnCard, textType: 'itemTitle' }),
        textBox(left + 16, 326, 170, 132, [
          { text: tr('Short description'), size: 14, color: mutedOnCard, align: 'center' },
        ], { defaultColor: mutedOnCard, lineHeight: 1.5, textType: 'item' }),
      ]
    }),
  ])

  // 12. Closing / Thank You
  const closing = makeSlide('closing', 'Closing', 'end', [
    textBox(120, 186, 760, 94, [
      { text: tr('Thank You'), size: 52, color: textOnBg, bold: true, align: 'center' },
    ], { textType: 'title', lineHeight: 1.15 }),
    rect(450, 294, 100, 6, badgeFill, { radius: 3 }),
    textBox(160, 320, 680, 56, [
      { text: tr('Questions or contact details'), size: 20, color: mutedOnBg, align: 'center' },
    ], { textType: 'subtitle', lineHeight: 1.4 }),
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
  ]
}
