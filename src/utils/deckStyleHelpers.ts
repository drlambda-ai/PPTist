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

const VARIED_LAYOUT_ARCHETYPES = [
  'Hero callout panel on the left (strong accent or contrasting block) paired with stacked horizontal insight cards on the right.',
  'Horizontal multi-column numbered step or pillar flow across the slide with top accent bars or crisp circular step badges.',
  'Two-column structured comparison layout with contrasting header bars and clean vertical visual separation.',
  'Top executive takeaway banner spanning the slide width with a structured 2x2 modular grid of concise cards below.',
  'Vertical numbered timeline or milestone rail along the left connected to aligned detail callouts on the right.',
  'Asymmetric spotlight layout: one prominent focal insight card occupying roughly half the canvas beside compact supporting callout strips.',
  'Split narrative column on one side paired with a bold highlight or key-takeaways sidebar framed by a vertical accent strip.',
  'Banded horizontal rows with left-aligned number badges, generous spacing, and crisp left-to-right scanning.',
]

/** Pick a deterministic per-page visual layout archetype so parallel edit_all_pages workers do not repeat layouts. */
export const variedLayoutHint = (pageIndex: number, totalPages: number): string => {
  const safeIndex = Math.max(0, Math.floor(pageIndex))
  if (safeIndex === 0 && totalPages > 1) {
    return 'Layout archetype for this cover slide (page 1): create a distinct editorial cover composition — visibly restructure the title block with strong visual hierarchy, add a crisp accent bar or structured focal panel, align any subtitle or byline cleanly away from the title, and avoid leaving the existing boxes at the same positions.'
  }
  const idx = (totalPages > 1 ? safeIndex - 1 : safeIndex) % VARIED_LAYOUT_ARCHETYPES.length
  return `Layout archetype for page ${safeIndex + 1} (so adjacent slides do not repeat the same layout): ${VARIED_LAYOUT_ARCHETYPES[idx]} Adapt cleanly to this slide's actual elements and existing images without inventing data or dropping content. If this slide's existing structure fits another clean infographic arrangement better, adapt it rather than returning no changes.`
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
