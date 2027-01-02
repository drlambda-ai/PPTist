import tinycolor from 'tinycolor2'
import type { Slide } from '../types/slides'
import {
  cssColorOf,
  enforceMinFontSizePx,
  fontFamiliesIn,
  fontFamilyOf,
  fontSizesPx,
  removeInlineFontFamily,
  replaceInlineColors,
  setCssColor,
  setFontFamily,
  stripHtmlTags,
} from './plainText'

export interface StyleHelperDeps {
  width: number
  height: number
  isBackdrop: (el: any) => boolean
  isBand: (el: any) => boolean
  elText: (el: any) => string
  readingOrder: (sl: Slide) => any[]
  copiedBackground: (sl: Slide) => any
}

export interface SourcePageStyle {
  bgColor: string
  backdrop: any | null
  bgOverlay: any | null
  titleColor: string
  bodyColor: string
  titleFont: string
  bodyFont: string
  boxFill: string
  boxOutline: any | null
  bodyHasBoxFill: boolean
  cardTextColor: string
  accentFill: string
}

export interface DeckInsertStyle {
  backdrop: any | null
  bgOverlay: any | null
  boxFill: string
  boxOutline: any | null
  accentFill: string
  cardTextColor: string
  bodyFont: string
}

const isNeutralGrey = (c: any) => {
  if (!c) return true
  const tc = tinycolor(c)
  if (!tc.isValid()) return true
  const { r, g, b } = tc.toRgb()
  return Math.max(r, g, b) - Math.min(r, g, b) < 24
}

const cleanFontName = (raw: string) =>
  String(raw || '').split('&quot;').join('').trim().slice(0, 60)

const isVisibleColor = (c: any, minAlpha = 0.15) =>
  !!c && tinycolor(c).isValid() && tinycolor(c).getAlpha() >= minAlpha

const elementHtml = (el: any) => String(el?.type === 'text' ? el?.content ?? '' : el?.text?.content ?? '')

const extractTextStyle = (el: any) => {
  if (!el) return { color: '', font: '' }
  const html = elementHtml(el)
  const color = cssColorOf(html) || String(el?.defaultColor || el?.text?.defaultColor || '').trim()
  const font = cleanFontName(fontFamilyOf(html) || String(el?.defaultFontName || el?.text?.defaultFontName || ''))
  return { color, font }
}

const solidOrGradientColor = (bg: any): string => {
  if (!bg) return ''
  if (bg.type === 'solid' && isVisibleColor(bg.color, 0.5)) return String(bg.color)
  if (bg.type === 'gradient' && Array.isArray(bg.gradient?.colors) && bg.gradient.colors.length) {
    const first = bg.gradient.colors[0]?.color
    if (isVisibleColor(first, 0.5)) return String(first)
  }
  return ''
}

const isFullSlideLayer = (el: any, width: number, height: number) =>
  Number(el?.width || 0) >= width * 0.95 && Number(el?.height || 0) >= height * 0.95

const overlapFraction = (a: any, b: any) => {
  const area = Number(a.width || 0) * Number(a.height || 0)
  if (area <= 0) return 0
  const w = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)
  const h = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top)
  if (w <= 0 || h <= 0) return 0
  return (w * h) / area
}

/** Pick the dominant opaque color directly behind a text element, if any. */
export const surfaceBehindElement = (
  el: any,
  elements: any[],
  bgColor: string,
  isBand: (x: any) => boolean,
): string => {
  if (el?.gradient || el?.pattern) return ''
  if (isVisibleColor(el?.fill, 0.7) && !isBand(el)) {
    return String(el.fill)
  }
  const idx = elements.indexOf(el)
  const under = (idx >= 0 ? elements.slice(0, idx) : elements)
    .slice()
    .reverse()
    .find((x: any) =>
      x !== el
      && overlapFraction(el, x) >= 0.3
      && (x.type === 'image'
        ? x.filters?.opacity !== '0%'
        : x.type === 'shape' && (!!x.gradient || !!x.pattern || isVisibleColor(x.fill, 0.1))))
  if (under) {
    if (under.type === 'shape' && !under.gradient && !under.pattern && isVisibleColor(under.fill, 0.7)) {
      return String(under.fill)
    }
    return ''
  }
  return bgColor
}

/** Keep requested text color when readable on `surface`, or substitute the highest-contrast fallback. */
export const pickReadableColor = (desiredColor: string, surface: string, minRatio = 2.5): string => {
  if (!desiredColor || !tinycolor(desiredColor).isValid()) return desiredColor
  if (!surface || !isVisibleColor(surface, 0.6)) return desiredColor
  if (tinycolor.readability(desiredColor, surface) >= minRatio) return desiredColor
  return tinycolor.mostReadable(surface, [desiredColor, '#FFFFFF', '#1F2937', '#000000'], { includeFallbackColors: true }).toHexString()
}

/** Extract visual tokens (title/body colors & fonts, card fill/outline, background) from a source slide. */
export const extractSourcePageStyle = (src: Slide, deps: StyleHelperDeps): SourcePageStyle => {
  const ordered = deps.readingOrder(src)
  const textEls = ordered.filter((e: any) => (e.type === 'text' || (e.type === 'shape' && e.text)) && deps.elText(e))
  const hasMarked = textEls.some((e: any) => e.textType === 'title' || e.text?.type === 'title')
  const isTitle = (e: any) => e.textType === 'title' || e.text?.type === 'title' || (!hasMarked && e === textEls[0])
  const titleEls = textEls.filter(isTitle)
  const bodyEls = textEls.filter(e => !isTitle(e))

  const tStyle = extractTextStyle(titleEls[0] || bodyEls[0])
  const bStyle = extractTextStyle(bodyEls[0] || titleEls[0])

  const cardFilter = (e: any) =>
    (e.type === 'shape' || e.type === 'text')
    && !deps.isBackdrop(e)
    && !isFullSlideLayer(e, deps.width, deps.height)
    && Number(e.width || 0) * Number(e.height || 0) >= 0.015 * deps.width * deps.height
    && isVisibleColor(e.fill, 0.15)
    && !deps.isBand(e)

  const filledBody = bodyEls.filter(cardFilter)
  const cards = (filledBody.length ? filledBody : (src.elements as any[]).filter(cardFilter))
  const fillCounts = new Map<string, { fill: string; outline: any; count: number }>()
  for (const c of cards) {
    const key = tinycolor(c.fill).toRgbString()
    const prev = fillCounts.get(key)
    fillCounts.set(key, {
      fill: String(c.fill),
      outline: prev?.outline || (c.outline ? JSON.parse(JSON.stringify(c.outline)) : null),
      count: (prev?.count || 0) + 1,
    })
  }
  const bestCard = [...fillCounts.values()].sort((a, b) => b.count - a.count)[0]
  const cardTextEl = bodyEls.find(e => cardFilter(e)) || bodyEls.find(e => {
    const sf = surfaceBehindElement(e, src.elements as any[], '', deps.isBand)
    return !!sf && sf === bestCard?.fill
  })
  const cardTextColor = cardTextEl ? extractTextStyle(cardTextEl).color : ''

  const backdrop = (src.elements as any[]).find((e: any) => e.type === 'image' && deps.isBackdrop(e)) || null
  const bgOverlay = (src.elements as any[]).find((e: any) => e.type === 'shape' && !deps.elText(e) && isFullSlideLayer(e, deps.width, deps.height)) || null
  const bgColor = solidOrGradientColor(src.background)
  const boxFill = bestCard?.fill || ''
  const excludedAccentKeys = new Set([bgColor, boxFill].filter(Boolean).map(c => tinycolor(c).toRgbString()))
  const accentCandidates = (src.elements as any[]).filter((e: any) =>
    e.type === 'shape'
    && !deps.isBackdrop(e)
    && !deps.isBand(e)
    && !isFullSlideLayer(e, deps.width, deps.height)
    && isVisibleColor(e.fill, 0.4)
    && !isNeutralGrey(e.fill)
    && !excludedAccentKeys.has(tinycolor(e.fill).toRgbString()),
  )
  const smallAccent = accentCandidates.find((e: any) => Number(e.width || 0) * Number(e.height || 0) < 0.05 * deps.width * deps.height)
  const accentFill = String((smallAccent || accentCandidates[0])?.fill || '')
  return {
    bgColor,
    backdrop,
    bgOverlay,
    titleColor: tStyle.color || bStyle.color,
    bodyColor: bStyle.color || tStyle.color,
    titleFont: tStyle.font || bStyle.font,
    bodyFont: bStyle.font || tStyle.font,
    boxFill,
    boxOutline: bestCard?.outline || null,
    bodyHasBoxFill: filledBody.length > 0,
    cardTextColor,
    accentFill,
  }
}

/** Extract shared template backdrop, card fill, and accent color for newly inserted/expanded slides. */
export const extractDeckInsertStyle = (
  slides: Slide[],
  baseIndex: number,
  isFlat: (sl: Slide) => boolean,
  deps: StyleHelperDeps,
): DeckInsertStyle => {
  const safeBaseIdx = Math.min(Math.max(0, baseIndex), Math.max(0, slides.length - 1))
  const base = slides[safeBaseIdx]
  if (!base) {
    return { backdrop: null, bgOverlay: null, boxFill: '', boxOutline: null, accentFill: '', cardTextColor: '', bodyFont: '' }
  }

  // Only inherit a full-slide backdrop image when it is a shared deck template backdrop (>= 2 non-flat slides share src).
  const backdropCounts = new Map<string, { count: number; el: any }>()
  for (const sl of slides) {
    if (isFlat(sl)) continue
    const bd = (sl.elements as any[]).find((e: any) => e.type === 'image' && deps.isBackdrop(e) && e.src)
    if (!bd) continue
    const prev = backdropCounts.get(bd.src)
    backdropCounts.set(bd.src, { count: (prev?.count || 0) + 1, el: prev?.el || bd })
  }
  const baseStyle = extractSourcePageStyle(base, deps)
  let backdrop: any | null = null
  if (!isFlat(base)) {
    if (baseStyle.backdrop?.src && (backdropCounts.get(baseStyle.backdrop.src)?.count || 0) >= 2) {
      backdrop = baseStyle.backdrop
    }
    else {
      const topShared = [...backdropCounts.values()].filter(x => x.count >= 2).sort((a, b) => b.count - a.count)[0]
      if (topShared) backdrop = topShared.el
    }
  }

  let boxFill = baseStyle.boxFill
  let boxOutline = baseStyle.boxOutline
  let accentFill = baseStyle.accentFill
  let cardTextColor = baseStyle.cardTextColor
  let bodyFont = baseStyle.bodyFont

  if (!boxFill || !accentFill || !bodyFont) {
    const others = slides
      .map((sl, idx) => ({ sl, idx }))
      .filter(({ sl, idx }) => idx !== safeBaseIdx && idx > 0 && !isFlat(sl))
      .sort((a, b) => Math.abs(a.idx - safeBaseIdx) - Math.abs(b.idx - safeBaseIdx))
    const boxMap = new Map<string, { fill: string; outline: any; textColor: string; count: number; dist: number }>()
    const accentMap = new Map<string, { fill: string; count: number; dist: number }>()
    for (const { sl, idx } of others) {
      const st = extractSourcePageStyle(sl, deps)
      const dist = Math.abs(idx - safeBaseIdx)
      if (!bodyFont && st.bodyFont) bodyFont = st.bodyFont
      if (st.boxFill) {
        const key = tinycolor(st.boxFill).toRgbString()
        const prev = boxMap.get(key)
        boxMap.set(key, {
          fill: prev?.fill || st.boxFill,
          outline: prev?.outline || st.boxOutline,
          textColor: prev?.textColor || st.cardTextColor,
          count: (prev?.count || 0) + 1,
          dist: prev ? Math.min(prev.dist, dist) : dist,
        })
      }
      if (st.accentFill) {
        const key = tinycolor(st.accentFill).toRgbString()
        const prev = accentMap.get(key)
        accentMap.set(key, {
          fill: prev?.fill || st.accentFill,
          count: (prev?.count || 0) + 1,
          dist: prev ? Math.min(prev.dist, dist) : dist,
        })
      }
    }
    if (!boxFill && boxMap.size) {
      const best = [...boxMap.values()].sort((a, b) => b.count - a.count || a.dist - b.dist)[0]
      boxFill = best.fill
      boxOutline = best.outline
      if (!cardTextColor) cardTextColor = best.textColor
    }
    if (!accentFill && accentMap.size) {
      const best = [...accentMap.values()].sort((a, b) => b.count - a.count || a.dist - b.dist)[0]
      accentFill = best.fill
    }
  }

  return {
    backdrop,
    bgOverlay: !isFlat(base) ? baseStyle.bgOverlay : null,
    boxFill,
    boxOutline,
    accentFill,
    cardTextColor,
    bodyFont,
  }
}

/** Summarise a reference page's concrete palette and typography tokens for deck-wide redesign instructions. */
export const describeReferencePageStyle = (src: Slide, deps: StyleHelperDeps): string => {
  const style = extractSourcePageStyle(src, deps)
  const parts: string[] = []
  const canvasFill = style.bgOverlay && isVisibleColor(style.bgOverlay.fill, 0.5) ? String(style.bgOverlay.fill) : style.bgColor
  if (canvasFill) parts.push(`canvas ${canvasFill}`)
  if (style.boxFill) parts.push(`card fill ${style.boxFill}`)

  const seen = new Set<string>([canvasFill, style.boxFill].filter(Boolean).map(c => tinycolor(c).toRgbString()))
  const accents: string[] = []
  for (const el of (src.elements || []) as any[]) {
    if (el.type !== 'shape' || deps.isBackdrop(el) || deps.isBand(el) || isFullSlideLayer(el, deps.width, deps.height)) continue
    if (!isVisibleColor(el.fill, 0.4)) continue
    const key = tinycolor(el.fill).toRgbString()
    if (seen.has(key)) continue
    seen.add(key)
    accents.push(String(el.fill))
    if (accents.length >= 4) break
  }
  if (accents.length) parts.push(`accents ${accents.join(', ')}`)

  const bodySurface = style.boxFill || canvasFill
  const orderedTexts = deps.readingOrder(src).filter((e: any) => (e.type === 'text' || (e.type === 'shape' && e.text)) && deps.elText(e))
  const readableBody = orderedTexts
    .slice(1)
    .filter(e => deps.elText(e).length > 8)
    .map(e => ({ el: e, color: extractTextStyle(e).color, surface: surfaceBehindElement(e, src.elements as any[], canvasFill, deps.isBand) }))
    .find(x => x.color && (!bodySurface || tinycolor.readability(x.color, bodySurface) >= 3))
  const titleColor = style.titleColor ? pickReadableColor(style.titleColor, canvasFill) : ''
  const bodyColor = readableBody?.color || (style.cardTextColor || style.bodyColor ? pickReadableColor(style.cardTextColor || style.bodyColor, bodySurface) : '')

  if (titleColor || style.titleFont) {
    parts.push(`title ${[titleColor, style.titleFont ? `(${style.titleFont})` : ''].filter(Boolean).join(' ')}`)
  }
  if (bodyColor || style.bodyFont) {
    parts.push(`body ${[bodyColor, style.bodyFont ? `(${style.bodyFont})` : ''].filter(Boolean).join(' ')}`)
  }
  return parts.join('; ')
}

export type SlideLayoutFamily =
  | ''
  | 'left-hero-right-stack'
  | 'right-hero-left-stack'
  | 'equal-columns'
  | 'two-columns'
  | 'stacked-rows'
  | 'top-banner-grid'
  | 'inverted-pyramid'
  | 'timeline'
  | 'chevron-flow'
  | 'staircase'
  | 'center-hub'
  | 'split-canvas'
  | 'funnel'
  | 'editorial'
  | 'quadrant'
  | 'wide-left-sidebar'
  | 'top-dark-split'
  | 'kpi-grid'
  | 'staggered-bars'
  | 'horizontal-roadmap'

/** Classify a slide's coarse card/panel geometry so repeat layout passes avoid reusing the same structure. */
export const describeSlideLayoutStructure = (slide: Slide, width: number, height: number): SlideLayoutFamily => {
  const els: any[] = Array.isArray(slide?.elements) ? slide.elements : []
  const cards = els.filter((e: any) =>
    e?.type === 'shape'
    && !stripHtmlTags(String(e.text?.content || '')).trim()
    && isVisibleColor(e.fill, 0.2)
    && Number(e.width || 0) >= 140
    && Number(e.height || 0) >= 70
    && !isFullSlideLayer(e, width, height),
  )
  // Drop small header strips nested inside a taller card so card count reflects actual layout blocks.
  const body = cards.filter((c: any) => !(
    Number(c.height || 0) < 85
    && cards.some((o: any) =>
      o !== c
      && Number(o.left || 0) <= Number(c.left || 0) + 10
      && Number(o.left || 0) + Number(o.width || 0) >= Number(c.left || 0) + Number(c.width || 0) - 10
      && Number(o.top || 0) <= Number(c.top || 0) + 10
      && Number(o.top || 0) + Number(o.height || 0) >= Number(c.top || 0) + Number(c.height || 0) - 10)
  ))
  if (body.length < 2) return ''
  if (body.every((c: any) => Number(c.width || 0) >= width * 0.62)) return 'stacked-rows'
  const tops = body.map((c: any) => Number(c.top || 0))
  const heights = body.map((c: any) => Number(c.height || 0))
  if (Math.max(...tops) - Math.min(...tops) <= 45 && Math.max(...heights) - Math.min(...heights) <= 65) {
    return body.length === 2 ? 'two-columns' : 'equal-columns'
  }
  const lefts = body.filter((c: any) => Number(c.left || 0) + Number(c.width || 0) / 2 < width * 0.48)
  const rights = body.filter((c: any) => Number(c.left || 0) + Number(c.width || 0) / 2 >= width * 0.48)
  if (lefts.length === 1 && rights.length >= 2 && Number(lefts[0].height || 0) > Math.max(...rights.map((r: any) => Number(r.height || 0))) * 1.35) {
    return 'left-hero-right-stack'
  }
  if (rights.length === 1 && lefts.length >= 2 && Number(rights[0].height || 0) > Math.max(...lefts.map((l: any) => Number(l.height || 0))) * 1.35) {
    return 'right-hero-left-stack'
  }
  const wide = body.filter((c: any) => Number(c.width || 0) >= width * 0.72)
  const narrow = body.filter((c: any) => Number(c.width || 0) < width * 0.72)
  if (wide.length === 1 && narrow.length >= 2) {
    return Number(wide[0].top || 0) < Math.min(...narrow.map((n: any) => Number(n.top || 0))) ? 'top-banner-grid' : 'inverted-pyramid'
  }
  if (body.length === 4 && body.every((c: any) => Number(c.width || 0) < width * 0.52 && Number(c.height || 0) < height * 0.48)) {
    return 'quadrant'
  }
  return ''
}

const VARIED_LAYOUT_ARCHETYPES: { family: SlideLayoutFamily, prompt: string }[] = [
  {
    family: 'left-hero-right-stack',
    prompt: 'Left dark hero panel (~38% width on the left) paired with stacked horizontal insight cards on the right (~56% width).',
  },
  {
    family: 'equal-columns',
    prompt: 'Equal-width vertical pillar columns side by side across the canvas with crisp top accent bars and open lower typography (no circular number badges).',
  },
  {
    family: 'right-hero-left-stack',
    prompt: 'Mirror spotlight: large contrasting hero block on the RIGHT (~38% width) paired with clean left-bordered horizontal callout strips stacked on the LEFT (~56% width).',
  },
  {
    family: 'top-banner-grid',
    prompt: 'Full-width dark executive summary banner across the top third, with open borderless multi-column text blocks separated by crisp vertical hairlines below.',
  },
  {
    family: 'timeline',
    prompt: 'Vertical milestone timeline rail down the far left (thin vertical line + small diamond or square node markers) connected to aligned horizontal detail blocks on the right.',
  },
  {
    family: 'chevron-flow',
    prompt: 'Horizontal left-to-right stepped process flow across the center using connected directional header blocks/chevrons with concise supporting copy underneath each step.',
  },
  {
    family: 'inverted-pyramid',
    prompt: 'Two-tier inverted pyramid: two broad side-by-side cards across the upper half above one full-width contrasting synthesis/takeaway bar spanning the bottom third.',
  },
  {
    family: 'staircase',
    prompt: 'Ascending diagonal staircase of staggered cards rising from bottom-left toward top-right (each step offset horizontally and vertically) to convey progression or escalation.',
  },
  {
    family: 'kpi-grid',
    prompt: 'Bold focal-stat / key-claim anchor block on the top-left paired with compact modular tiles framed in an L-shape beside and below it.',
  },
  {
    family: 'split-canvas',
    prompt: 'Full-bleed vertical split canvas: left half tinted with a deep contrasting background and light text, right half clean light canvas with structured points and horizontal hairlines.',
  },
  {
    family: 'horizontal-roadmap',
    prompt: 'Horizontal timeline/roadmap axis spanning the middle of the slide with alternating callout cards anchored cleanly above and below the axis.',
  },
  {
    family: 'center-hub',
    prompt: 'Central focal hub block positioned in the middle of the canvas flanked symmetrically by paired supporting callout panels on the left and right.',
  },
  {
    family: 'stacked-rows',
    prompt: 'Full-width horizontal zebra-banded rows (alternating soft tint and crisp white bands, bold left label column + right explanation column, no separated card gaps).',
  },
  {
    family: 'two-columns',
    prompt: 'Strictly two equal side-by-side comparison panels with bold contrasting top header strips and a crisp center divider (never 1+2 asymmetric).',
  },
  {
    family: 'funnel',
    prompt: 'Centered tapered funnel of stacked narrowing horizontal bars progressing from broadest context at top to the sharpest focused conclusion at bottom.',
  },
  {
    family: 'editorial',
    prompt: 'Minimalist editorial spread: oversized typographic lead claim on the left accented only by a thick vertical bar (no card box) + clean ruled list with thin horizontal dividers on the right.',
  },
  {
    family: 'quadrant',
    prompt: 'Structured 2x2 quadrant matrix with subtle cross-hair axis dividers and small corner accent tabs framing each quadrant.',
  },
  {
    family: 'staggered-bars',
    prompt: 'Compact full-width framing strip at top above staggered-height vertical bar/pillar cards rising from a shared bottom baseline.',
  },
  {
    family: 'top-dark-split',
    prompt: 'Horizontal dual-zone split: bold dark/tinted upper-half feature band spanning the width with a light lower-half multi-point strip and small square accent markers.',
  },
  {
    family: 'wide-left-sidebar',
    prompt: 'Wide narrative main card on the left (~62% width, clean light card with left accent bar) paired with a narrow dark contrasting key-takeaways sidebar on the right (~32% width).',
  },
]

/** Pick a deterministic per-page visual layout archetype so parallel edit_all_pages workers do not repeat layouts across slides or redo passes. */
export const variedLayoutHint = (
  pageIndex: number,
  totalPages: number,
  variationPass = 0,
  currentFamily: SlideLayoutFamily = '',
  assignedIdx?: number,
): string => {
  const safeIndex = Math.max(0, Math.floor(pageIndex))
  const pass = Math.max(0, Math.floor(variationPass))
  if (safeIndex === 0 && totalPages > 1) {
    const coverShift = pass > 0
      ? ' Because this is a redo pass, visibly change the cover composition away from its current panel coordinates (for example, switch between a full-bleed split canvas, an editorial top-band + bottom accent strip, or an asymmetric side hero panel) instead of keeping the existing box in place.'
      : ''
    return `Layout archetype for this cover slide (page 1): create a distinct editorial cover composition — visibly restructure the title block with strong visual hierarchy, add a crisp accent bar or structured focal panel, align any subtitle or byline cleanly away from the title, and avoid leaving the existing boxes at the same positions.${coverShift}`
  }
  const base = totalPages > 1 ? safeIndex - 1 : safeIndex
  // Step by 7 per repeat pass (gcd(7, 20) = 1) so every pass rotates every slide to a new archetype.
  let idx = typeof assignedIdx === 'number' && assignedIdx >= 0 && assignedIdx < VARIED_LAYOUT_ARCHETYPES.length
    ? Math.floor(assignedIdx)
    : (base + pass * 7) % VARIED_LAYOUT_ARCHETYPES.length
  if (assignedIdx === undefined && currentFamily) {
    for (let step = 0; step < VARIED_LAYOUT_ARCHETYPES.length; step++) {
      const candidate = (idx + step) % VARIED_LAYOUT_ARCHETYPES.length
      if (VARIED_LAYOUT_ARCHETYPES[candidate].family !== currentFamily) {
        idx = candidate
        break
      }
    }
  }
  const chosen = VARIED_LAYOUT_ARCHETYPES[idx]
  const mustChange = currentFamily || pass > 0
    ? ` MUST CHANGE GEOMETRY: this slide currently uses ${currentFamily ? `a "${currentFamily}" layout` : 'a previous layout'} — move, resize, and restructure the panels/shapes into the new archetype above, removing old card frames that do not fit. Do NOT keep the existing card boxes at their current coordinates or only tweak fills/borders.`
    : ''
  return `Layout archetype for page ${safeIndex + 1} (distinct across the deck so no two nearby slides share the same layout): ${chosen.prompt} Adapt cleanly to this slide's actual text count and existing images without inventing data or dropping content, and always restructure into this visibly distinct geometric arrangement rather than leaving cards in place.${mustChange}`
}

/** Allocate varied layout hints jointly across all slides so avoiding one slide's current layout never collides with nearby slides. */
export const planVariedLayoutHints = (
  slides: Slide[],
  width: number,
  height: number,
  variationPass = 0,
  fixedIndices?: Set<number>,
): string[] => {
  const total = slides.length
  const pass = Math.max(0, Math.floor(variationPass))
  const L = VARIED_LAYOUT_ARCHETYPES.length
  const windowSize = Math.max(1, L - 2) // all L archetypes have distinct families, so >= 2 remain outside the window
  const recent: number[] = []
  return slides.map((slide, pageIndex) => {
    const currentFamily = describeSlideLayoutStructure(slide, width, height)
    if (fixedIndices?.has(pageIndex)) {
      const fixedIdx = currentFamily ? VARIED_LAYOUT_ARCHETYPES.findIndex(a => a.family === currentFamily) : -1
      if (fixedIdx >= 0) recent.push(fixedIdx)
      return variedLayoutHint(pageIndex, total, pass, currentFamily)
    }
    if (pageIndex === 0 && total > 1) return variedLayoutHint(0, total, pass, currentFamily)
    const base = total > 1 ? pageIndex - 1 : pageIndex
    const start = (base + pass * 7) % L
    const blocked = new Set(recent.slice(-windowSize))
    let chosenIdx = start
    for (let step = 0; step < L; step++) {
      const candidate = (start + step) % L
      if (!blocked.has(candidate) && (!currentFamily || VARIED_LAYOUT_ARCHETYPES[candidate].family !== currentFamily)) {
        chosenIdx = candidate
        break
      }
    }
    recent.push(chosenIdx)
    return variedLayoutHint(pageIndex, total, pass, currentFamily, chosenIdx)
  })
}

export interface AddPageLayoutDeps {
  width: number
  height: number
  isFlat: (sl: Slide) => boolean
  isBackdrop: (el: any) => boolean
  elText: (el: any) => string
}

const slideContentImageCount = (slide: Slide, deps: AddPageLayoutDeps): number =>
  ((slide?.elements || []) as any[]).filter((e: any) => e?.type === 'image' && !deps.isBackdrop(e)).length

const slideTextElementCount = (slide: Slide, deps: AddPageLayoutDeps): number =>
  ((slide?.elements || []) as any[]).filter((e: any) => !!deps.elText(e)).length

const coarseGeometrySignature = (slide: Slide, deps: AddPageLayoutDeps): string => {
  const els = (slide?.elements || []) as any[]
  const cards = els
    .filter((e: any) =>
      e?.type === 'shape'
      && !deps.elText(e)
      && isVisibleColor(e.fill, 0.2)
      && Number(e.width || 0) >= 120
      && Number(e.height || 0) >= 60
      && !isFullSlideLayer(e, deps.width, deps.height))
    .map((e: any) => `c:${Math.round(Number(e.left || 0) / 40)},${Math.round(Number(e.top || 0) / 40)},${Math.round(Number(e.width || 0) / 40)},${Math.round(Number(e.height || 0) / 40)}`)
    .sort()
  const imgs = els
    .filter((e: any) => e?.type === 'image' && !deps.isBackdrop(e))
    .map((e: any) => `i:${Math.round(Number(e.left || 0) / 40)},${Math.round(Number(e.top || 0) / 40)},${Math.round(Number(e.width || 0) / 40)},${Math.round(Number(e.height || 0) / 40)}`)
    .sort()
  if (cards.length < 2 && imgs.length === 0) return ''
  return `${cards.join('|')}#${imgs.join('|')}`
}

const sameVisualLayout = (a: Slide | undefined, b: Slide | undefined, deps: AddPageLayoutDeps): boolean => {
  if (!a || !b) return false
  if (a.id && b.id && a.id === b.id) return true
  const famA = describeSlideLayoutStructure(a, deps.width, deps.height)
  const famB = describeSlideLayoutStructure(b, deps.width, deps.height)
  if (famA && famB && famA === famB) return true
  const sigA = coarseGeometrySignature(a, deps)
  const sigB = coarseGeometrySignature(b, deps)
  return !!sigA && sigA === sigB
}

/**
 * Pick an existing slide whose layout add_page should clone so newly added slides do not become
 * back-to-back visual twins of their immediate neighbors (and avoid inheriting unneeded photo slots).
 * Respects `layoutNamed` when the user explicitly chose a source slide or cover/divider layout.
 */
export const pickAddPageLayoutSource = (
  slides: Slide[],
  insertAt: number,
  askedIdx: number,
  layoutNamed: boolean,
  deps: AddPageLayoutDeps,
  prevOverride?: Slide,
  checkNext = true,
): Slide | undefined => {
  const usable = (sl?: Slide): sl is Slide => !!sl && !deps.isFlat(sl) && slideTextElementCount(sl, deps) > 0
  const asked = slides[askedIdx]
  if (layoutNamed && usable(asked)) return asked

  const prev = prevOverride || (insertAt > 0 ? slides[insertAt - 1] : undefined)
  const next = checkNext && insertAt >= 0 && insertAt < slides.length ? slides[insertAt] : undefined
  const collidesWithNeighbor = (sl: Slide) => sameVisualLayout(sl, prev, deps) || sameVisualLayout(sl, next, deps)

  if (!prevOverride && usable(asked) && !collidesWithNeighbor(asked)) return asked

  const askedTexts = usable(asked) ? slideTextElementCount(asked, deps) : 2
  const candidates = slides
    .map((sl, idx) => ({ sl, idx }))
    .filter(({ sl, idx }) => {
      if (!usable(sl) || idx === 0) return false
      if (askedTexts >= 2 && slideTextElementCount(sl, deps) < 2) return false
      return !collidesWithNeighbor(sl)
    })
    .sort((a, b) =>
      slideContentImageCount(a.sl, deps) - slideContentImageCount(b.sl, deps)
      || Math.abs(a.idx - insertAt) - Math.abs(b.idx - insertAt),
    )
  if (candidates.length) return candidates[0].sl

  const relaxed = slides
    .map((sl, idx) => ({ sl, idx }))
    .filter(({ sl, idx }) => usable(sl) && idx > 0 && !collidesWithNeighbor(sl))
    .sort((a, b) =>
      slideContentImageCount(a.sl, deps) - slideContentImageCount(b.sl, deps)
      || Math.abs(a.idx - insertAt) - Math.abs(b.idx - insertAt),
    )
  if (relaxed.length) return relaxed[0].sl

  return usable(asked) ? asked : slides.find(usable)
}

/** Build the updated `background` and `elements` for a target slide matching `src`'s look. */
export const applyCopiedPageStyle = (src: Slide, target: Slide, deps: StyleHelperDeps) => {
  const style = extractSourcePageStyle(src, deps)
  const targetOrdered = deps.readingOrder(target)
  const targetTexts = targetOrdered.filter((e: any) => (e.type === 'text' || (e.type === 'shape' && e.text)) && deps.elText(e))
  const hasMarked = targetTexts.some((e: any) => e.textType === 'title' || e.text?.type === 'title')
  const isTitle = (e: any) => e.textType === 'title' || e.text?.type === 'title' || (!hasMarked && e === targetTexts[0])

  const withoutBackdrop = (target.elements as any[]).filter(
    (e: any) => !(e.type === 'image' && deps.isBackdrop(e))
      && !(e.type === 'shape' && !deps.elText(e) && isFullSlideLayer(e, deps.width, deps.height)),
  )

  // First pass: copy card/textbox fills and small decorative accent fills before evaluating text contrast.
  const withBoxFills = withoutBackdrop.map((e: any) => {
    if ((!style.boxFill && !style.accentFill) || deps.isBand(e) || isFullSlideLayer(e, deps.width, deps.height)) return e
    const isContentArea = Number(e.width || 0) * Number(e.height || 0) >= 0.015 * deps.width * deps.height
    const isTextBox = e.type === 'text' || (e.type === 'shape' && e.text)
    const hasOwnFill = isVisibleColor(e.fill, 0.15)
    if (e.type === 'shape' && !deps.elText(e) && !isContentArea && isVisibleColor(e.fill, 0.4) && style.accentFill) {
      return {
        ...e,
        fill: style.accentFill,
      }
    }
    if (!style.boxFill) return e
    if (e.type === 'shape' && !deps.elText(e) && isContentArea && hasOwnFill) {
      return {
        ...e,
        fill: style.boxFill,
        ...(style.boxOutline && e.outline ? { outline: JSON.parse(JSON.stringify(style.boxOutline)) } : {}),
      }
    }
    if (isTextBox && deps.elText(e) && !isTitle(e) && (hasOwnFill || style.bodyHasBoxFill)) {
      return {
        ...e,
        fill: style.boxFill,
        ...(style.boxOutline && (e.outline || style.bodyHasBoxFill) ? { outline: JSON.parse(JSON.stringify(style.boxOutline)) } : {}),
      }
    }
    if (isTextBox && isTitle(e) && hasOwnFill) {
      return { ...e, fill: style.boxFill }
    }
    return e
  })

  // Second pass: copy title/body colors & fonts and enforce readable contrast against the resulting surface.
  const effectiveSlideBg = style.backdrop ? '' : style.bgColor
  const finalElements = withBoxFills.map((e: any, idx: number) => {
    if (!(e.type === 'text' || (e.type === 'shape' && e.text)) || !deps.elText(e)) return e
    const title = isTitle(e)
    const desiredFont = title ? style.titleFont : style.bodyFont
    const hasCardSurface = isVisibleColor(e.fill, 0.5) && !deps.isBand(e)
    const desiredColor = title
      ? style.titleColor
      : (hasCardSurface && style.cardTextColor ? style.cardTextColor : style.bodyColor)

    const surface = surfaceBehindElement(e, withBoxFills.slice(0, idx + 1), effectiveSlideBg, deps.isBand)
    const finalColor = desiredColor ? pickReadableColor(desiredColor, surface) : ''

    let html = elementHtml(e)
    if (finalColor) html = setCssColor(html, finalColor)
    if (desiredFont) html = setFontFamily(html, desiredFont)

    if (e.type === 'text') {
      return {
        ...e,
        ...(finalColor ? { defaultColor: finalColor } : {}),
        ...(desiredFont ? { defaultFontName: desiredFont } : {}),
        content: html,
      }
    }
    return {
      ...e,
      text: {
        ...e.text,
        ...(finalColor ? { defaultColor: finalColor } : {}),
        ...(desiredFont ? { defaultFontName: desiredFont } : {}),
        content: html,
      },
    }
  })

  const prefixLayers: any[] = []
  if (style.bgOverlay) prefixLayers.push({ ...JSON.parse(JSON.stringify(style.bgOverlay)), id: `${style.bgOverlay.id}-${target.id}`.slice(0, 40) })
  if (style.backdrop) prefixLayers.push({ ...JSON.parse(JSON.stringify(style.backdrop)), id: `${style.backdrop.id}-${target.id}`.slice(0, 40) })
  const copiedBackdrop = [...prefixLayers, ...finalElements]

  return {
    background: deps.copiedBackground(src),
    elements: copiedBackdrop,
  }
}

/** Return element patches fixing any text boxes left below 2.5 contrast ratio after theme changes. */
export const fixSlideThemeContrast = (
  sl: Slide,
  fallbackFontColor: string,
  isBand: (e: any) => boolean,
  elText: (e: any) => string,
): Array<{ id: string; props: Record<string, any> }> => {
  const bg = sl.background?.type === 'image' ? '' : solidOrGradientColor(sl.background)
  const patches: Array<{ id: string; props: Record<string, any> }> = []
  const els = (sl.elements || []) as any[]
  for (let i = 0; i < els.length; i++) {
    const e = els[i]
    if (!(e.type === 'text' || (e.type === 'shape' && e.text)) || !elText(e)) continue
    const surface = surfaceBehindElement(e, els.slice(0, i + 1), bg, isBand)
    if (!surface || !isVisibleColor(surface, 0.6)) continue
    const html = elementHtml(e)
    const current = cssColorOf(html) || String(e.defaultColor || e.text?.defaultColor || fallbackFontColor || '')
    if (!current || !tinycolor(current).isValid()) continue
    if (tinycolor.readability(current, surface) >= 2.5) continue
    const readable = pickReadableColor(fallbackFontColor || current, surface)
    if (!readable || readable === current) continue
    const nextHtml = setCssColor(html, readable)
    if (e.type === 'text') {
      patches.push({ id: e.id, props: { defaultColor: readable, content: nextHtml } })
    }
    else {
      patches.push({ id: e.id, props: { text: { ...e.text, defaultColor: readable, content: nextHtml } } })
    }
  }
  return patches
}

/** True when the deck holds enough provenance metadata to tell user-uploaded images from stock/AI ones. */
export const canResolveOwnImages = (
  slides: Slide[],
  attached: Set<string>,
  pics: Record<string, string> = {},
): boolean => {
  if (attached.size > 0) return true
  return slides.some(sl =>
    (sl.elements as any[]).some(e => e.type === 'image' && (typeof e.own === 'boolean' || Boolean(pics[e.id]))),
  )
}

/** True when `el` must be kept during `remove_images`. */
export const shouldKeepImage = (
  el: any,
  opts: {
    backdropsStay: boolean
    keepOwn: boolean
    isBackdrop: boolean
    attached: Set<string>
    pics?: Record<string, string>
  },
): boolean => {
  if (opts.backdropsStay && opts.isBackdrop) return true
  if (!opts.keepOwn) return false
  if (opts.attached.has(el.src) || opts.isBackdrop) return true
  if (typeof el.own === 'boolean') return el.own !== false
  // Legacy elements without `own` flag: only remove ones explicitly recorded as stock/AI in `pics`.
  return !opts.pics?.[el.id]
}

/**
 * Collect the element IDs to delete from one slide for `remove_images`, plus whether
 * a non-flat `slide.background` image should be cleared to solid white.
 * When removing the background (`0` in `images`, a numbered backdrop target, or
 * fallback when no content images exist), removes ALL non-kept full-slide backdrop
 * image elements rather than only the first one (so stacked backdrop + overlay layers
 * do not leave a second full-slide background image behind).
 */
export const collectRemoveImageTargets = (
  sl: Slide,
  opts: {
    images?: number[]
    noPicturesAtAll: boolean
    backdropsStay: boolean
    keepOwn?: boolean
    onlyFullPicture: boolean
    isFlat: boolean
    pictures: any[]
    isBackdrop: (el: any) => boolean
    isLogo: (el: any) => boolean
    kept: (el: any) => boolean
  },
): { dropIds: string[]; clearSlideBackground: boolean } => {
  const { images, noPicturesAtAll, backdropsStay, keepOwn = false, onlyFullPicture, isFlat, pictures: imgs, isBackdrop, isLogo, kept } = opts
  const els = (sl.elements || []) as any[]
  const content = imgs.filter(e => !isLogo(e) && !isBackdrop(e) && !kept(e))
  const backdrops = onlyFullPicture
    ? []
    : els.filter(e => e.type === 'image' && isBackdrop(e) && !isLogo(e) && !kept(e))

  let targets: any[] = []
  let removingBackdrop = false
  if (images?.length) {
    for (const k of images) {
      if (k === 0) {
        removingBackdrop = true
        targets.push(...backdrops)
      }
      else {
        const picked = imgs[k - 1]
        if (!picked) continue
        if (isBackdrop(picked)) {
          removingBackdrop = true
          targets.push(...backdrops)
        }
        else {
          targets.push(picked)
        }
      }
    }
  }
  else if (noPicturesAtAll) {
    if (content.length) {
      targets = content
    }
    else {
      removingBackdrop = true
      targets = onlyFullPicture ? [] : els.filter(e => e.type === 'image' && !isLogo(e))
    }
  }
  else if (content.length) {
    targets = content
  }
  else {
    removingBackdrop = !backdropsStay
    targets = backdrops
  }

  const dropIds = [...new Set(targets.filter(e => e && !kept(e)).map(e => String(e.id)))]
  const explicitBackground = Boolean(images?.includes(0))
  const isImportedBackground = sl.background?.type === 'image' && Boolean((sl.background as any).image?.imported)
  const clearSlideBackground = Boolean(
    removingBackdrop
    && !backdropsStay
    && !keepOwn
    && !isFlat
    && sl.background?.type === 'image'
    && (!isImportedBackground || explicitBackground),
  )
  return { dropIds, clearSlideBackground }
}

/** True when `el` matches a text-tool scope ('all', 'titles', 'body', or 'selected'). */
export const matchesTextScope = (
  sl: Slide,
  el: any,
  scope: string | undefined,
  selectedIds: string[],
  isTitle: (slide: Slide, item: any) => boolean,
  elText: (item: any) => string,
): boolean => {
  if (!(el.type === 'text' || (el.type === 'shape' && el.text)) || !elText(el)) return false
  if (scope === 'titles') return isTitle(sl, el)
  if (scope === 'body') return !isTitle(sl, el)
  if (scope === 'selected') {
    const selectedSet = new Set(selectedIds)
    const anySelectedOnSlide = (sl.elements as any[]).some(
      item => selectedSet.has(item.id) && (item.type === 'text' || (item.type === 'shape' && item.text)) && elText(item),
    )
    if (anySelectedOnSlide) return selectedSet.has(el.id)
  }
  return true
}

/** Pick the most frequent explicit font family across `slides`, returning '' if none is set. */
export const pickDominantFont = (slides: Slide[], elText: (item: any) => string): string => {
  const counts = new Map<string, number>()
  for (const sl of slides) {
    for (const el of sl.elements as any[]) {
      if (!(el.type === 'text' || (el.type === 'shape' && el.text)) || !elText(el)) continue
      const { font } = extractTextStyle(el)
      if (!font) continue
      counts.set(font, (counts.get(font) || 0) + 1)
    }
  }
  let best = ''
  let bestCount = 0
  for (const [font, count] of counts.entries()) {
    if (count > bestCount) {
      best = font
      bestCount = count
    }
  }
  return best
}

/** When `change_image` targets image 0 without explicit "background", pick the first unkept free content image if any exist. */
export const resolveUnkeptContentImage = (
  contentCount: number,
  kept: Set<number>,
  isFree: (idx: number) => boolean,
): number => {
  for (let idx = 1; idx <= contentCount; idx++) {
    if (!kept.has(idx) && isFree(idx)) return idx
  }
  return contentCount > 0 && Array.from({ length: contentCount }, (_, k) => k + 1).every(idx => kept.has(idx)) ? 0 : -1
}

const elementPlainText = (el: any): string =>
  stripHtmlTags(String(el?.type === 'text' ? el?.content ?? '' : el?.text?.content ?? '')).trim()

const ensureReadableOnSurface = (color: string, surface: string, preferred: string, minRatio = 3): string => {
  if (!color || !tinycolor(color).isValid()) return color
  if (!surface || !isVisibleColor(surface, 0.6)) return color
  if (tinycolor.readability(color, surface) >= minRatio) return color
  if (tinycolor.readability(preferred, surface) >= minRatio) return preferred
  return tinycolor.mostReadable(surface, [preferred, '#333333', '#1F2937', '#FFFFFF', '#000000'], { includeFallbackColors: true }).toHexString()
}

const parseCssPx = (raw: string | undefined): number => {
  if (!raw || typeof raw !== 'string') return 0
  const trimmed = raw.trim().toLowerCase()
  if (trimmed.endsWith('px')) return Number(trimmed.slice(0, -2)) || 0
  if (trimmed.endsWith('pt')) return (Number(trimmed.slice(0, -2)) || 0) * (4 / 3)
  return Number(trimmed) || 0
}

/**
 * Set every slide to a clean solid #ffffff background, strip purely decorative full-bleed
 * background images and empty background-only shapes, lighten neutral dark card shapes on
 * dark decks, and restore readable text contrast.
 */
export const cleanSlidesToWhiteCanvas = (
  slides: Slide[],
  canvasWidth: number,
  canvasHeight: number,
): Slide[] => {
  const nextSlides: Slide[] = JSON.parse(JSON.stringify(slides))
  const canvasArea = Math.max(1, canvasWidth * canvasHeight)
  const isDecorativeBgShape = (el: any) =>
    el.type === 'shape'
    && !elementPlainText(el)
    && Number(el.width || 0) * Number(el.height || 0) >= 0.7 * canvasArea
  const isFullBleedBgImage = (el: any) =>
    el.type === 'image'
    && (el.isBackground === true || Number(el.width || 0) * Number(el.height || 0) >= 0.8 * canvasArea)
  const isNeutralDarkCardShape = (el: any) => {
    if (el.type !== 'shape' || el.gradient || el.pattern) return false
    if (!isVisibleColor(el.fill, 0.5)) return false
    const area = Number(el.width || 0) * Number(el.height || 0)
    if (area < 0.03 * canvasArea || area > 0.7 * canvasArea) return false
    const color = tinycolor(el.fill)
    return color.isValid() && color.isDark() && color.toHsl().s <= 0.25
  }
  const isDarkSlide = (slide: Slide): boolean => {
    const bgColor = solidOrGradientColor(slide.background)
    if (bgColor && tinycolor(bgColor).isDark()) return true
    const els = (slide.elements || []) as any[]
    if (els.some((el: any) => {
      if (!isDecorativeBgShape(el)) return false
      if (el.gradient && Array.isArray(el.gradient.colors) && el.gradient.colors.length) {
        const first = el.gradient.colors[0]?.color
        return isVisibleColor(first, 0.5) && tinycolor(first).isDark()
      }
      return !el.pattern && isVisibleColor(el.fill, 0.5) && tinycolor(el.fill).isDark()
    })) return true
    const hasBgImage = slide.background?.type === 'image' || els.some(isFullBleedBgImage)
    if (!hasBgImage) return false
    return els.some((el: any, idx: number) => {
      if (el.type !== 'text' || isVisibleColor(el.fill, 0.5) || !elementPlainText(el)) return false
      if (surfaceBehindElement(el, els.slice(0, idx + 1), '', () => false) !== '') return false
      const { color } = extractTextStyle(el)
      return isVisibleColor(color, 0.5) && tinycolor(color).isLight()
    })
  }
  const deckIsDark = nextSlides.some(isDarkSlide)

  for (const slide of nextSlides) {
    const els = (slide.elements || []) as any[]
    const isImportedFlat = slide.background?.type === 'image'
      && !!slide.background.image?.imported
      && !els.some((e: any) => e.type !== 'shape' || !!elementPlainText(e))
    if (isImportedFlat) continue

    slide.background = {
      type: 'solid',
      color: '#ffffff',
    }

    const hasForegroundContent = els.some(el => !isFullBleedBgImage(el) && !isDecorativeBgShape(el))

    let atBottomStack = true
    const keptElements: any[] = []
    for (const el of els) {
      if (isDecorativeBgShape(el)) {
        continue
      }
      if (isFullBleedBgImage(el)) {
        if (hasForegroundContent && (el.isBackground === true || atBottomStack)) {
          continue
        }
      }
      atBottomStack = false
      keptElements.push(el)
    }

    const lightenedCards = new Set<any>()
    if (deckIsDark) {
      for (const el of keptElements) {
        if (!isNeutralDarkCardShape(el)) continue
        el.fill = '#f8fafc'
        if (el.outline && (el.outline.width === undefined || el.outline.width > 0)) {
          el.outline = {
            ...el.outline,
            color: '#e2e8f0',
          }
        }
        lightenedCards.add(el)
      }
    }

    for (let i = 0; i < keptElements.length; i++) {
      const el = keptElements[i]
      if (el.type === 'text' || (el.type === 'shape' && el.text)) {
        const surface = surfaceBehindElement(el, keptElements.slice(0, i + 1), '#ffffff', () => false)
        if (!surface || !isVisibleColor(surface, 0.6)) continue
        const onLightenedCard = lightenedCards.has(el)
          || (lightenedCards.size > 0 && surface === '#f8fafc')
        const preferredText = onLightenedCard ? '#1e293b' : '#333333'
        if (el.type === 'text') {
          const currentDefault = el.defaultColor || preferredText
          const fixedDefault = ensureReadableOnSurface(currentDefault, surface, preferredText)
          if (el.defaultColor || fixedDefault !== preferredText || surface === '#ffffff' || onLightenedCard) {
            el.defaultColor = fixedDefault
          }
          if (el.content) {
            el.content = replaceInlineColors(el.content, c => ensureReadableOnSurface(c, surface, preferredText))
          }
        }
        else if (el.text) {
          const currentDefault = el.text.defaultColor || preferredText
          const fixedDefault = ensureReadableOnSurface(currentDefault, surface, preferredText)
          if (el.text.defaultColor || fixedDefault !== preferredText || surface === '#ffffff' || onLightenedCard) {
            el.text.defaultColor = fixedDefault
          }
          if (el.text.content) {
            el.text.content = replaceInlineColors(el.text.content, c => ensureReadableOnSurface(c, surface, preferredText))
          }
        }
      }
      else if (el.type === 'table' && Array.isArray(el.data)) {
        const rowCount = el.data.length
        for (let r = 0; r < rowCount; r++) {
          const row = el.data[r]
          const colCount = row.length
          for (let c = 0; c < colCount; c++) {
            const cell = row[c]
            if (!cell.style?.color) continue
            const isThemedBand = !!el.theme && isVisibleColor(el.theme.color, 0.6) && (
              (el.theme.rowHeader && r === 0)
              || (el.theme.rowFooter && r === rowCount - 1)
              || (el.theme.colHeader && c === 0)
              || (el.theme.colFooter && c === colCount - 1)
            )
            const cellSurface = isVisibleColor(cell.style.backcolor, 0.6)
              ? cell.style.backcolor
              : isThemedBand
                ? el.theme.color
                : '#ffffff'
            cell.style.color = ensureReadableOnSurface(cell.style.color, cellSurface, '#333333')
          }
        }
      }
      else if (el.type === 'chart' && el.textColor) {
        const chartSurface = isVisibleColor(el.fill, 0.6) ? el.fill : '#ffffff'
        el.textColor = ensureReadableOnSurface(el.textColor, chartSurface, '#333333')
      }
      else if (el.type === 'latex' && el.color) {
        el.color = ensureReadableOnSurface(el.color, '#ffffff', '#333333')
      }
    }

    slide.elements = keptElements
  }

  return nextSlides
}

/**
 * Apply a heading/body font pairing across all slides and enforce a minimum readable body font size floor.
 */
export const applyFontPairingToSlides = (
  slides: Slide[],
  headingFont: string,
  bodyFont: string,
  minBodyPx = 14,
): Slide[] => {
  const nextSlides: Slide[] = JSON.parse(JSON.stringify(slides))

  for (const slide of nextSlides) {
    const els = (slide.elements || []) as any[]
    const textEls = els.filter(el => (el.type === 'text' || (el.type === 'shape' && el.text)) && elementPlainText(el))
    const hasExplicitTitle = textEls.some(el => el.textType === 'title' || el.text?.type === 'title')
    const topMostText = textEls.length
      ? textEls.slice().sort((a, b) => (Number(a.top || 0) - Number(b.top || 0)) || (Number(a.left || 0) - Number(b.left || 0)))[0]
      : null

    const isHeadingElement = (el: any, html: string): boolean => {
      if (el.textType === 'title' || el.text?.type === 'title') return true
      if (!hasExplicitTitle && el === topMostText) return true
      const sizes = fontSizesPx(html)
      if (sizes.length && Math.max(...sizes) >= 22) return true
      const lowerHtml = html.toLowerCase()
      return lowerHtml.includes('<h1') || lowerHtml.includes('<h2')
    }

    for (const el of els) {
      if (el.type === 'text') {
        const html = String(el.content || '')
        const heading = isHeadingElement(el, html)
        const targetFont = heading ? headingFont : bodyFont
        el.defaultFontName = targetFont
        if (html) {
          el.content = enforceMinFontSizePx(removeInlineFontFamily(html), minBodyPx)
        }
      }
      else if (el.type === 'shape' && el.text) {
        const html = String(el.text.content || '')
        const heading = isHeadingElement(el, html)
        const targetFont = heading ? headingFont : bodyFont
        el.text.defaultFontName = targetFont
        if (html) {
          el.text.content = enforceMinFontSizePx(removeInlineFontFamily(html), minBodyPx)
        }
      }
      else if (el.type === 'table' && Array.isArray(el.data)) {
        for (const row of el.data) {
          for (const cell of row) {
            if (!cell.style) cell.style = {}
            cell.style.fontname = bodyFont
            if (cell.style.fontsize) {
              const px = parseCssPx(cell.style.fontsize)
              if (px > 0 && px < minBodyPx) {
                cell.style.fontsize = `${minBodyPx}px`
              }
            }
          }
        }
      }
    }
  }

  return nextSlides
}

/** Collect all font families referenced by a deck's theme and slide elements for Google Font hydration on load. */
export const collectDeckFonts = (slides: Slide[], themeFontName?: string): string[] => {
  const fonts = new Set<string>()
  const add = (font?: string) => {
    const cleaned = String(font || '').trim()
    if (cleaned) fonts.add(cleaned)
  }
  add(themeFontName)
  for (const slide of slides || []) {
    for (const el of (slide.elements || []) as any[]) {
      if (el.type === 'text') {
        add(el.defaultFontName)
        if (el.content) {
          for (const f of fontFamiliesIn(el.content)) add(f)
        }
      }
      else if (el.type === 'shape' && el.text) {
        add(el.text.defaultFontName)
        if (el.text.content) {
          for (const f of fontFamiliesIn(el.text.content)) add(f)
        }
      }
      else if (el.type === 'table' && Array.isArray(el.data)) {
        for (const row of el.data) {
          for (const cell of row) add(cell.style?.fontname)
        }
      }
    }
  }
  return Array.from(fonts)
}

/**
 * Push multi-character text boxes clear of small decorative/numbered badges and newly
 * colliding same-column text boxes when a slide edit introduces overlaps (e.g. a circular
 * badge at x=402..457 overlapping an adjacent heading at x=425, or a heading and body
 * stacked at nearly the same top). Only adjusts collisions that did not exist in
 * `prevElements`, keeping intentional pre-existing overlays untouched.
 */
export const separateBadgeTextOverlaps = (
  elements: any[],
  prevElements: any[],
  slideWidth: number,
  elText: (e: any) => string,
  slideHeight = 562,
): any[] => {
  const rectOf = (e: any) => ({
    left: Number(e?.left || 0),
    top: Number(e?.top || 0),
    width: Number(e?.width || 0),
    height: Number(e?.height || 0),
  })
  const overlapArea = (a: any, b: any) => {
    const ar = rectOf(a), br = rectOf(b)
    const ox = Math.min(ar.left + ar.width, br.left + br.width) - Math.max(ar.left, br.left)
    const oy = Math.min(ar.top + ar.height, br.top + br.height) - Math.max(ar.top, br.top)
    return ox > 0 && oy > 0 ? ox * oy : 0
  }
  const prevById = new Map<string, any>((prevElements || []).map((e: any) => [String(e?.id || ''), e]))
  const badges = (elements || []).filter((e: any) =>
    e?.type === 'shape'
    && isVisibleColor(e.fill, 0.3)
    && Number(e.width || 0) > 0 && Number(e.width || 0) <= 80
    && Number(e.height || 0) > 0 && Number(e.height || 0) <= 80
    && !elText(e),
  )

  const movedOrResized = (cur: any, prev: any) => {
    if (!prev) return true
    const a = rectOf(cur), b = rectOf(prev)
    return Math.abs(a.left - b.left) > 1 || Math.abs(a.top - b.top) > 1 || Math.abs(a.width - b.width) > 1 || Math.abs(a.height - b.height) > 1
  }

  const afterBadges = elements.map((el: any) => {
    const text = elText(el)
    if (!text || text.length <= 3 || !badges.length) return el
    let cur = el
    for (const badge of badges) {
      if (badge.id === cur.id) continue
      const curOv = overlapArea(badge, cur)
      if (curOv <= 100) continue
      const prevBadge = prevById.get(String(badge.id || ''))
      const prevText = prevById.get(String(cur.id || ''))
      if (prevBadge && prevText) {
        if (!movedOrResized(badge, prevBadge) && !movedOrResized(cur, prevText)) continue
        const prevOv = overlapArea(prevBadge, prevText)
        if (prevOv > 0 && !(curOv > prevOv + 100 && curOv > prevOv * 1.5)) continue
      }

      const b = rectOf(badge), t = rectOf(cur)
      const bRight = b.left + b.width
      const bBottom = b.top + b.height
      const tRight = t.left + t.width
      const oy = Math.min(bBottom, t.top + t.height) - Math.max(b.top, t.top)
      // Badge sits to the left of the text box on the same horizontal band -> shift text right
      if (b.left < t.left + 24 && bRight > t.left && oy >= 12 && t.top < bBottom - 16) {
        const nextLeft = Math.round(bRight + 12)
        const rightBound = Math.min(tRight, Math.max(nextLeft + 120, slideWidth - 16))
        const nextWidth = Math.round(rightBound - nextLeft)
        if (nextWidth >= 120 && nextLeft < slideWidth - 120) {
          cur = { ...cur, left: nextLeft, width: nextWidth }
        }
      }
      // Badge sits directly above the top of the text box -> nudge text below the badge
      else if (t.top >= b.top + 8 && t.top < bBottom && t.left < bRight - 8 && tRight > b.left + 8) {
        const nextTop = Math.round(bBottom + 8)
        if (nextTop + t.height <= slideHeight - 4) cur = { ...cur, top: nextTop }
      }
    }
    return cur
  })

  // Second pass: separate newly introduced or materially worsened vertical collisions between
  // same-column text boxes without crushing box height near the bottom edge.
  const out = afterBadges.map(e => ({ ...e }))
  const textIndices = out
    .map((e, idx) => ({ e, idx, text: elText(e) }))
    .filter(x => x.text.length > 3)
    .sort((a, b) => Number(a.e.top || 0) - Number(b.e.top || 0) || a.text.length - b.text.length)

  for (let i = 0; i < textIndices.length; i++) {
    for (let j = i + 1; j < textIndices.length; j++) {
      const upper = out[textIndices[i].idx]
      const lower = out[textIndices[j].idx]
      const curOv = overlapArea(upper, lower)
      if (curOv <= 200) continue
      const prevA = prevById.get(String(upper.id || ''))
      const prevB = prevById.get(String(lower.id || ''))
      if (prevA && prevB) {
        if (!movedOrResized(upper, prevA) && !movedOrResized(lower, prevB)) continue
        const prevOv = overlapArea(prevA, prevB)
        if (prevOv > 0 && !(curOv > prevOv + 200 && curOv > prevOv * 1.5)) continue
      }

      const ur = rectOf(upper), lr = rectOf(lower)
      const ox = Math.min(ur.left + ur.width, lr.left + lr.width) - Math.max(ur.left, lr.left)
      if (ox < 0.4 * Math.min(ur.width, lr.width)) continue
      const nextTop = Math.round(ur.top + ur.height + 8)
      if (nextTop > lr.top && nextTop + lr.height <= slideHeight - 8) {
        out[textIndices[j].idx] = { ...lower, top: nextTop }
      }
    }
  }
  return out
}

const SHAPE_TEXT_FLAT_KEYS = ['content', 'defaultColor', 'defaultFontName', 'lineHeight', 'paragraphSpace'] as const

/**
 * Merge patch change objects that share an element id instead of letting a later entry
 * (e.g. `{ id, height }` after `{ id, content }`) clobber earlier edited fields.
 * Preserves last-write order across equivalent flat (`content`) and nested (`text.content`) fields.
 */
export const mergePatchChanges = (rawChanges: readonly any[] | null | undefined): Record<string, any> => {
  const merged: Record<string, any> = {}
  if (!Array.isArray(rawChanges)) return merged
  for (const c of rawChanges) {
    if (!c || typeof c !== 'object' || !c.id) continue
    const id = String(c.id)
    const prev = merged[id]
    if (!prev) {
      merged[id] = { ...c }
      continue
    }
    const next = { ...prev, ...c }
    const hasNestedText = c.text && typeof c.text === 'object'
    if (prev.text && hasNestedText) {
      next.text = { ...prev.text, ...c.text }
    }
    if (hasNestedText) {
      for (const k of SHAPE_TEXT_FLAT_KEYS) {
        if (k in c.text && !(k in c)) delete next[k]
      }
    }
    if (next.text && typeof next.text === 'object') {
      const updatedNested = { ...next.text }
      let changedNested = false
      for (const k of SHAPE_TEXT_FLAT_KEYS) {
        if (k in c && !(hasNestedText && k in c.text) && k in updatedNested) {
          delete updatedNested[k]
          changedNested = true
        }
      }
      if (changedNested) next.text = updatedNested
    }
    merged[id] = next
  }
  return merged
}

export interface BandTextCollision {
  elId: string
  bandId: string
  bandFill: string
  bandTop: number
  textBottom: number
  maxBottom: number
}

const hasVisibleBandFill = (el: any): boolean => {
  if (el?.opacity !== undefined && Number.isFinite(Number(el.opacity)) && Number(el.opacity) <= 0.05) return false
  if (el?.gradient || el?.pattern) return true
  if (typeof el?.fill !== 'string') return false
  const f = el.fill.trim()
  if (!f || f.toLowerCase() === 'none') return false
  const tc = tinycolor(f)
  return tc.isValid() && tc.getAlpha() > 0.05
}

/**
 * Detect text elements (both `type: 'text'` and text-bearing `type: 'shape'`) whose declared box
 * or measured rendered text extends down onto a non-containing filled decorative band below them.
 */
export const findBandTextCollisions = (
  elements: readonly any[],
  slideWidth: number,
  slideHeight: number,
  measuredHeights: ReadonlyMap<string, number>,
  elText: (el: any) => string,
): BandTextCollision[] => {
  const slideArea = Math.max(1, slideWidth * slideHeight)
  const bands = elements.filter((el) => {
    if (!el || el.type !== 'shape' || elText(el) || !hasVisibleBandFill(el)) return false
    const w = Number(el.width || 0), h = Number(el.height || 0)
    return w >= slideWidth * 0.25 && h >= 40 && w * h < 0.8 * slideArea
  })
  if (!bands.length) return []

  const collisions: BandTextCollision[] = []
  for (const el of elements) {
    if (!el || (el.type !== 'text' && el.type !== 'shape')) continue
    const txt = elText(el)
    if (!txt) continue
    const eLeft = Number(el.left || 0), eTop = Number(el.top || 0)
    const eWidth = Number(el.width || 0), eHeight = Number(el.height || 0)
    const eArea = eWidth * eHeight
    if (eArea <= 0) continue

    const measured = measuredHeights.get(String(el.id || ''))
    let actualBottom = eTop + eHeight
    if (typeof measured === 'number' && Number.isFinite(measured) && measured > eHeight) {
      const align = el.type === 'shape' ? String(el.text?.align || 'middle') : 'top'
      actualBottom = align === 'middle'
        ? eTop + eHeight / 2 + measured / 2
        : align === 'bottom'
          ? eTop + eHeight
          : eTop + measured
    }

    for (const band of bands) {
      if (band.id === el.id) continue
      const bLeft = Number(band.left || 0), bTop = Number(band.top || 0)
      const bWidth = Number(band.width || 0), bHeight = Number(band.height || 0)
      if (eTop >= bTop) continue // sits inside or below the band, not spilling down from above it
      const ox = Math.min(eLeft + eWidth, bLeft + bWidth) - Math.max(eLeft, bLeft)
      if (ox < 20) continue
      const declOy = Math.max(0, Math.min(eTop + eHeight, bTop + bHeight) - Math.max(eTop, bTop))
      if (ox * declOy >= 0.5 * eArea) continue // this band is a panel behind the text, not an adjacent band
      if (actualBottom > bTop - 2) {
        collisions.push({
          elId: String(el.id),
          bandId: String(band.id),
          bandFill: String(band.fill || 'filled'),
          bandTop: Math.round(bTop),
          textBottom: Math.round(actualBottom),
          maxBottom: Math.round(bTop - 8),
        })
      }
    }
  }
  return collisions
}

/**
 * Compute the widest width a text/shape element can expand to on the right without encroaching
 * within `gap` px of any non-band sibling element sharing its vertical span or the slide edge.
 */
export const maxClearBoxWidth = (
  el: any,
  elements: readonly any[],
  slideWidth: number,
  slideHeight: number,
  elText: (x: any) => string,
  gap = 16,
): number => {
  const left = Number(el?.left || 0)
  const top = Number(el?.top || 0)
  const width = Number(el?.width || 0)
  const height = Number(el?.height || 0)
  const slideArea = Math.max(1, slideWidth * slideHeight)
  let rightLimit = slideWidth - gap
  for (const other of elements) {
    if (!other || other.id === el.id) continue
    const oLeft = Number(other.left || 0), oTop = Number(other.top || 0)
    const oWidth = Number(other.width || 0), oHeight = Number(other.height || 0)
    if (oWidth <= 0 || oHeight <= 0) continue
    // Ignore full-slide backdrops and large background bands/panels
    if (other.type === 'shape' && !elText(other) && oWidth * oHeight >= 0.2 * slideArea) continue
    if (other.type === 'image' && oWidth * oHeight >= 0.65 * slideArea) continue
    // Any sibling starting to the right of `el.left` (including one already overlapping `el`'s right edge) caps width
    const oy = Math.min(top + height, oTop + oHeight) - Math.max(top, oTop)
    if (oy <= 4) continue
    if (oLeft > left + 8) {
      rightLimit = Math.min(rightLimit, oLeft - gap)
    }
  }
  return Math.max(width, Math.floor(rightLimit - left))
}

/**
 * Verify which candidate pages in an edit_all_pages batch actually differ in the live slides array
 * from their pre-step snapshots, preventing false "Updated pages ..." claims if any slide reverted.
 */
export const filterActuallyChangedPages = (
  todoIds: readonly string[],
  preSnapshots: ReadonlyMap<string, string>,
  currentSlides: readonly any[],
  untouchedPages: readonly number[],
  failedPages: readonly number[],
  earlierEditedIds: ReadonlySet<string>,
): { updatedPages: number[]; changedThisStepPages: number[]; droppedPages: number[] } => {
  const untouchedSet = new Set(untouchedPages)
  const failedSet = new Set(failedPages)
  const indexById = new Map<string, number>()
  currentSlides.forEach((sl, idx) => {
    if (sl?.id) indexById.set(String(sl.id), idx)
  })
  const updatedPages: number[] = []
  const changedThisStepPages: number[] = []
  const droppedPages: number[] = []
  for (const id of todoIds) {
    const idx = indexById.get(id)
    if (idx === undefined) continue
    const pageNo = idx + 1
    if (untouchedSet.has(pageNo) || failedSet.has(pageNo)) continue
    const before = preSnapshots.get(id)
    const now = JSON.stringify(currentSlides[idx])
    const mutatedNow = before === undefined || now !== before
    if (!mutatedNow && !earlierEditedIds.has(id)) {
      droppedPages.push(pageNo)
    }
    else {
      updatedPages.push(pageNo)
      if (mutatedNow) changedThisStepPages.push(pageNo)
    }
  }
  return { updatedPages, changedThisStepPages, droppedPages }
}

export interface ShapeFormulaLike {
  editable?: boolean
  defaultValue?: number[]
  formula: (width: number, height: number, values?: number[]) => string
}

/**
 * Recompute `viewBox` and `path` for a `pathFormula` shape (such as `roundRect`) whenever
 * its geometry changed or its stored `viewBox` disagrees with `[width, height]`.
 * Prevents resized AI shapes from rendering distorted or overflowing their bounding box.
 */
export const syncShapePathFormula = (
  el: any,
  formulas: Record<string, ShapeFormulaLike>,
  prev?: any,
): any => {
  if (!el || el.type !== 'shape' || !el.pathFormula) return el
  const def = formulas[String(el.pathFormula)]
  if (!def || typeof def.formula !== 'function') return el
  const w = Number(el.width || 0)
  const h = Number(el.height || 0)
  if (!(w > 0 && h > 0)) return el
  const vb = Array.isArray(el.viewBox) ? el.viewBox : []
  const sizeMismatch = Math.abs(Number(vb[0] || 0) - w) > 1 || Math.abs(Number(vb[1] || 0) - h) > 1
  const changed = !prev
    || prev.width !== el.width
    || prev.height !== el.height
    || prev.pathFormula !== el.pathFormula
    || JSON.stringify(prev.viewBox) !== JSON.stringify(el.viewBox)
    || JSON.stringify(prev.keypoints) !== JSON.stringify(el.keypoints)
  if (!changed && !sizeMismatch) return el
  const rawKeypoints = Array.isArray(el.keypoints) ? el.keypoints : []
  const keypoints = Array.isArray(def.defaultValue)
    ? def.defaultValue.map((fallback, i) => {
      const raw = rawKeypoints[i]
      const v = raw === null || raw === undefined || raw === '' ? Number.NaN : Number(raw)
      return Number.isFinite(v) ? v : fallback
    })
    : (Array.isArray(el.keypoints) && el.keypoints.length && el.keypoints.every((x: any) => typeof x === 'number' && Number.isFinite(x))
      ? el.keypoints
      : undefined)
  const path = def.editable
    ? def.formula(w, h, keypoints)
    : def.formula(w, h)
  return {
    ...el,
    viewBox: [w, h],
    path,
    ...(def.editable && keypoints ? { keypoints } : {}),
  }
}

/**
 * Insert `back`-layered boxes into `stay` so they sit above full-slide backdrops and above
 * larger non-text container shapes they overlap, while remaining behind overlapping text.
 */
export const insertBackElements = (
  stay: readonly any[],
  back: readonly any[],
  fullSlide: (el: any) => boolean,
  elText: (el: any) => string,
): any[] => {
  const out = [...stay]
  const area = (x: any) => Math.max(0, Number(x?.width || 0)) * Math.max(0, Number(x?.height || 0))
  const overlaps = (a: any, b: any) => {
    const ox = Math.min(Number(a.left || 0) + Number(a.width || 0), Number(b.left || 0) + Number(b.width || 0)) - Math.max(Number(a.left || 0), Number(b.left || 0))
    const oy = Math.min(Number(a.top || 0) + Number(a.height || 0), Number(b.top || 0) + Number(b.height || 0)) - Math.max(Number(a.top || 0), Number(b.top || 0))
    return ox > 0 && oy > 0
  }
  const orderedBack = [...back].sort((a, b) => area(b) - area(a))
  for (const b of orderedBack) {
    let minAt = 0
    while (minAt < out.length && fullSlide(out[minAt])) minAt++
    let firstText = out.length
    for (let k = minAt; k < out.length; k++) {
      if (elText(out[k]) && overlaps(out[k], b)) {
        firstText = k
        break
      }
    }
    let at = minAt
    const bArea = area(b)
    for (let k = minAt; k < firstText; k++) {
      const cur = out[k]
      if (cur?.type === 'shape' && !elText(cur) && overlaps(cur, b) && area(cur) > bArea) {
        at = k + 1
      }
    }
    out.splice(Math.min(at, firstText), 0, b)
  }
  return out
}

/**
 * Summarize a completed step entry for the post-turn completeness check (`ask_json`)
 * without truncating away page lists (especially multi-slide `place_texts`) or outcomes.
 */
export const summarizeDoneForCompletenessCheck = (entry: string): string => {
  const raw = String(entry || '')
  const arrow = raw.lastIndexOf(' -> ')
  const head = arrow >= 0 ? raw.slice(0, arrow) : raw
  const tail = arrow >= 0 ? raw.slice(arrow + 4) : ''
  if (head.startsWith('place_texts ')) {
    try {
      const parsed = JSON.parse(head.slice('place_texts '.length))
      if (Array.isArray(parsed?.items) && parsed.items.length) {
        const pageNums = parsed.items
          .map((item: any) => Number(item?.page))
          .filter((n: number) => Number.isFinite(n) && n > 0)
        if (pageNums.length) {
          return `place_texts (placed user text on pages ${pageNums.join(', ')}) -> ${tail || 'done'}`
        }
      }
    }
    catch { /* fall through to generic summary */ }
  }
  if (raw.length <= 300) return raw
  if (arrow >= 0) {
    return `${head.slice(0, 200)} … -> ${tail.slice(0, 90)}`
  }
  return raw.slice(0, 300)
}

const isBoldHtml = (html: string): boolean => {
  const lower = String(html || '').toLowerCase()
  return lower.includes('font-weight: bold')
    || lower.includes('font-weight:bold')
    || lower.includes('font-weight: 700')
    || lower.includes('font-weight:700')
    || lower.includes('font-weight: 600')
    || lower.includes('font-weight:600')
    || lower.includes('<strong')
    || lower.includes('<b>')
    || lower.includes('<b ')
}

const isBarePageNumber = (plain: string): boolean => (
  plain.length >= 1 && plain.length <= 3 && [...plain].every(ch => ch >= '0' && ch <= '9')
)

/**
 * Compute the equalized font size (in px) for a single span inside a text box.
 * Mixed-size boxes scale proportionally by `target / max(boxSizes)` (and never enlarge
 * when `max(boxSizes) <= target`), preserving internal heading/body hierarchy instead
 * of flattening every span to `target`.
 */
export const resolveEqualizedRunSize = (
  px: number,
  boxSizes: readonly number[],
  target: number,
): number => {
  if (!boxSizes.length) return Math.max(8, Math.round(target))
  const minPx = Math.min(...boxSizes)
  const maxPx = Math.max(...boxSizes)
  if (maxPx - minPx >= 1) {
    if (maxPx <= target) return Math.max(8, Math.round(px))
    return Math.max(8, Math.round(px * (target / maxPx)))
  }
  return Math.max(8, Math.round(target))
}

/**
 * Plan uniform font sizes (in px) for uneven text boxes within each visual role
 * (titles, bold short subheadings, body) so `set_font_size(scale=1)` equalizes
 * matching boxes to the smallest size in their group (fitting without overflow).
 */
export const planEqualizedFontSizes = (
  slides: readonly Slide[],
  targetIds: readonly string[],
  opts: {
    scope?: string
    inScope: (sl: Slide, el: any) => boolean
    isTitle: (sl: Slide, el: any) => boolean
    htmlOf: (el: any) => string
    elText: (el: any) => string
    pxSizesOf: (html: string) => number[]
  },
): Map<string, number> => {
  const slideById = new Map<string, Slide>()
  for (const sl of slides) slideById.set(sl.id, sl)
  const items: Array<{ id: string; title: boolean; subheading: boolean; micro: boolean; size: number; sizes: number[] }> = []
  for (const id of targetIds) {
    const sl = slideById.get(id)
    if (!sl) continue
    for (const e of (sl.elements || []) as any[]) {
      if (!opts.inScope(sl, e)) continue
      const h = opts.htmlOf(e)
      const sizes = opts.pxSizesOf(h)
      const size = sizes.length ? Math.max(...sizes) : 16
      const title = opts.isTitle(sl, e)
      const plain = opts.elText(e).trim()
      const micro = !title && (size < 11 || isBarePageNumber(plain))
      const subheading = !title && !micro && plain.length > 0 && plain.length <= 60 && isBoldHtml(h)
      items.push({ id: String(e.id), title, subheading, micro, size, sizes: sizes.length ? sizes : [16] })
    }
  }
  const hasNonTitleSub = items.some(x => !x.title && x.subheading)
  const hasNonTitleBody = items.some(x => !x.title && !x.subheading && !x.micro)
  const splitSubheadings = hasNonTitleSub && hasNonTitleBody

  const groups = new Map<string, typeof items>()
  for (const it of items) {
    const role = opts.scope === 'titles'
      ? 'title'
      : it.title && opts.scope !== 'body' && opts.scope !== 'selected'
        ? 'title'
        : splitSubheadings && it.subheading
          ? 'subheading'
          : 'body'
    const list = groups.get(role) || []
    list.push(it)
    groups.set(role, list)
  }

  const out = new Map<string, number>()
  for (const [role, group] of groups.entries()) {
    const pool = role === 'body' && group.some(x => !x.micro)
      ? group.filter(x => !x.micro)
      : group
    if (pool.length < 2) continue
    const minSize = Math.min(...pool.map(x => x.size))
    const maxSize = Math.max(...pool.map(x => x.size))
    if (maxSize - minSize < 1) continue
    const target = Math.max(10, Math.round(minSize))
    for (const it of pool) {
      if (it.sizes.some(v => resolveEqualizedRunSize(v, it.sizes, target) !== Math.round(v))) {
        out.set(it.id, target)
      }
    }
  }
  return out
}

/**
 * Resolve `add_page` count and topics when `fill_from_file` inspects an attached document.
 * - Open-ended requests (`requestedCount <= 1` with no explicit single topic, e.g. "why only 10 slides?" / "add the rest"):
 *   add every uncovered section (`open.length`).
 * - Explicit targets (`requestedCount > 1`, or `requestedCount === 1` with an explicit 1-item `existingTopics`):
 *   preserve `requestedCount` instead of overriding it with `open.length`, capping `topics` to
 *   `open.slice(0, requestedCount)` when enough uncovered sections exist.
 */
export const resolveFillFromFilePlan = (
  open: readonly string[],
  requestedCount: number,
  existingTopics?: readonly string[],
): { count: number, topics: string[] | undefined, coversAllOpen: boolean } => {
  const req = Math.floor(Number(requestedCount) || 0)
  const cleanOpen = open.map(s => String(s || '').trim()).filter(Boolean)
  const cleanTopics = existingTopics ? existingTopics.map(s => String(s || '').trim()).filter(Boolean) : []
  if (!cleanOpen.length) {
    return {
      count: Math.max(req, 1),
      topics: existingTopics ? [...existingTopics] : undefined,
      coversAllOpen: true,
    }
  }
  if (req > 1 || (req === 1 && cleanTopics.length === 1)) {
    return {
      count: req,
      topics: req === 1 && cleanTopics.length === 1
        ? cleanTopics
        : (cleanOpen.length >= req ? cleanOpen.slice(0, req) : (existingTopics ? [...existingTopics] : undefined)),
      coversAllOpen: cleanOpen.length <= req,
    }
  }
  return {
    count: cleanOpen.length,
    topics: cleanOpen,
    coversAllOpen: true,
  }
}

/**
 * Compact `AIPPTSlide` content items to at most `maxItems` (default 4) per slide so `AIPPT()`
 * renders each requested topic onto exactly one slide without splitting or discarding later topics.
 */
export const capAipptContentItems = <T extends { type?: string, data?: unknown }>(
  slides: readonly T[],
  maxItems = 4,
): T[] => {
  const limit = Math.max(1, Math.floor(maxItems))
  return slides.map(slide => {
    const data = slide?.type === 'content' && slide?.data && typeof slide.data === 'object'
      ? (slide.data as { items?: Array<{ title?: string, text?: string }> })
      : null
    const items = data?.items
    if (!Array.isArray(items) || items.length <= limit) return slide
    const kept = items.slice(0, limit - 1)
    const rest = items.slice(limit - 1)
    const base = rest[0] || {}
    const extras = rest.slice(1)
      .map(it => [String(it?.title || '').trim(), String(it?.text || '').trim()].filter(Boolean).join(': '))
      .filter(Boolean)
    const mergedText = [String(base.text || '').trim(), ...extras].filter(Boolean).join('; ')
    return {
      ...slide,
      data: {
        ...data,
        items: [...kept, { ...base, text: mergedText }],
      },
    } as T
  })
}

/**
 * Choose which attached session documents belong to an `add_page` call when `from_users_file` is true:
 * 1. Docs explicitly read in the current turn (`readThisTurn`).
 * 2. Otherwise docs remembered from the previous turn's `read_file` (`lastReadFiles`), avoiding mixing unrelated attachments.
 * 3. Otherwise all non-empty session docs (when no specific file was ever singled out).
 */
export const pickSessionDocsForFileAdd = <T extends { name: string, text: string }>(
  docs: readonly T[],
  readThisTurn: ReadonlySet<string>,
  lastReadFiles?: readonly string[],
): T[] => {
  const withText = docs.filter(d => String(d?.text || '').trim())
  if (!withText.length) return []
  const current = withText.filter(d => readThisTurn.has(d.name))
  if (current.length) return current
  if (Array.isArray(lastReadFiles) && lastReadFiles.length) {
    const prevSet = new Set(lastReadFiles)
    const prev = withText.filter(d => prevSet.has(d.name))
    if (prev.length) return prev
  }
  return withText
}
