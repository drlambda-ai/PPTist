import { nanoid } from 'nanoid'
import tinycolor from 'tinycolor2'
import { FONT_PAIRINGS } from '@/configs/font'
import {
  buildThemeLayouts,
  ensureContrast,
  escapeHtml,
  RECT_PATH,
  reflowSlideToLayout,
  resolveLayoutTokens,
  roundedRectPath,
  SWITCHABLE_LAYOUT_IDS,
  type LayoutTokens,
  type SlideOutline,
  type SlideOutlineItem,
} from '@/configs/layouts'
import type {
  PPTElement,
  PPTImageElement,
  PPTShapeElement,
  PPTTableElement,
  PPTTextElement,
  Slide,
  SlideBackground,
  SlideTheme,
  TableCell,
  TextType,
} from '@/types/slides'
import { applyFontPairingToSlides, collectDeckFonts } from '@/utils/deckStyleHelpers'
import { loadGoogleFonts } from '@/utils/font'
import {
  cssColorOf,
  enforceMinFontSizePx,
  fontSizesPx,
  replaceInlineColors,
  setCssColor,
  stripHtmlTags,
} from '@/utils/plainText'

export type BrandKitLogoSize = 'sm' | 'md' | 'lg'
export type BrandKitLogoPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

export interface BrandKitConfig {
  name?: string
  primaryColor?: string
  accentColor?: string
  backgroundColor?: string
  textColor?: string
  fontPairingId?: string
  headingFont?: string
  bodyFont?: string
  logoUrl?: string
  logoSize?: BrandKitLogoSize
  logoPosition?: BrandKitLogoPosition
  footerText?: string
  isDark?: boolean
}

export interface VectorOutlineKpi {
  label: string
  value: string
  detail?: string
}

export interface VectorOutlineTable {
  headers: string[]
  rows: string[][]
}

export interface VectorOutlineItemInput {
  heading?: string
  title?: string
  body?: string
  text?: string
  bullets?: string[]
}

export interface VectorOutlineSlide {
  type?: 'cover' | 'contents' | 'transition' | 'content' | 'end'
  layout?: string
  title: string
  subtitle?: string
  bullets?: string[]
  items?: VectorOutlineItemInput[]
  kpis?: VectorOutlineKpi[]
  table?: VectorOutlineTable
  imageUrl?: string
  imageSrc?: string
  references?: string[]
  notes?: string
}

export interface VectorOutlineSection {
  title: string
  subtitle?: string
  layout?: string
  bullets?: string[]
  items?: VectorOutlineItemInput[]
  kpis?: VectorOutlineKpi[]
  table?: VectorOutlineTable
  imageUrl?: string
  imageSrc?: string
  references?: string[]
  slides?: VectorOutlineSlide[]
  notes?: string
}

export interface VectorDeckOutline {
  title: string
  subtitle?: string
  presenter?: string
  includeContents?: boolean
  includeClosing?: boolean
  closingTitle?: string
  closingSubtitle?: string
  sections?: VectorOutlineSection[]
  slides?: VectorOutlineSlide[]
}

export interface VectorTemplateJSON {
  title?: string
  width?: number
  height?: number
  theme?: Partial<SlideTheme>
  slides: Slide[]
}

export interface NativeVectorSpec {
  templateId?: string
  outline: VectorDeckOutline
  brandKit?: BrandKitConfig | null
  viewportSize?: number
  viewportRatio?: number
}

export interface BuildNativeVectorDeckOptions extends NativeVectorSpec {
  templateData?: VectorTemplateJSON
  loadTemplate?: (templateId: string) => Promise<VectorTemplateJSON | null>
}

export interface ApplyBrandKitOptions {
  viewportSize?: number
  viewportRatio?: number
  rethemeSlides?: boolean
}

const DEFAULT_OUTLINE = { width: 2, color: '#525252', style: 'solid' as const }
const DEFAULT_SHADOW = { h: 3, v: 3, blur: 2, color: '#808080' }
const BRAND_LOGO_NAME = 'brand-kit-logo'
const BRAND_FOOTER_NAME = 'brand-kit-footer'

const SAFE_DATA_IMAGE_PREFIXES = [
  'data:image/png;base64,',
  'data:image/jpeg;base64,',
  'data:image/jpg;base64,',
  'data:image/webp;base64,',
  'data:image/gif;base64,',
]

const LOGO_DIMENSIONS: Record<BrandKitLogoSize, { width: number; height: number }> = {
  sm: { width: 72, height: 28 },
  md: { width: 104, height: 40 },
  lg: { width: 136, height: 52 },
}

/** Allow only http(s), safe root-relative paths, or raster data:image base64 URIs (no regex). */
export const sanitizeImageUrl = (raw?: string): string => {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return ''
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i)
    if (code <= 31 || code === 127) return ''
  }
  const lower = trimmed.toLowerCase()
  if (lower.startsWith('data:')) {
    return SAFE_DATA_IMAGE_PREFIXES.some(prefix => lower.startsWith(prefix)) ? trimmed : ''
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href
    }
  }
  catch {
    return ''
  }
  return ''
}

const isImportedFlatSlide = (slide: Slide): boolean => {
  if (slide.background?.type !== 'image' || !slide.background.image?.imported) return false
  const nonBrandEls = (slide.elements || []).filter(
    el => el.name !== BRAND_LOGO_NAME && el.name !== BRAND_FOOTER_NAME,
  )
  return !nonBrandEls.some(el => {
    if (el.type !== 'shape') return true
    return Boolean(el.text?.content && stripHtmlTags(el.text.content).trim())
  })
}

const rgbChroma = (hex: string): number => {
  const rgb = tinycolor(hex).toRgb()
  return (Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b)) / 255
}

const validHex = (raw?: string): string => {
  if (!raw || !raw.trim()) return ''
  const tc = tinycolor(raw.trim())
  return tc.isValid() && tc.getAlpha() >= 0.5 ? tc.toHexString().toLowerCase() : ''
}

const colorsEqual = (a?: string, b?: string): boolean => {
  const ha = validHex(a)
  const hb = validHex(b)
  return Boolean(ha && hb && ha === hb)
}

const hueDistance = (h1: number, h2: number): number => {
  const diff = Math.abs(h1 - h2) % 360
  return diff > 180 ? 360 - diff : diff
}

const alphaCompositeHex = (fgRaw: string, bgHex: string, opacity = 1): string => {
  const baseHex = validHex(bgHex) || '#ffffff'
  if (!fgRaw || !fgRaw.trim()) return baseHex
  const fg = tinycolor(fgRaw.trim())
  if (!fg.isValid()) return baseHex
  const a = Math.max(0, Math.min(1, fg.getAlpha() * opacity))
  if (a <= 0.01) return baseHex
  if (a >= 0.99) return fg.toHexString().toLowerCase()
  const fgRgb = fg.toRgb()
  const bgRgb = tinycolor(baseHex).toRgb()
  const r = Math.round(fgRgb.r * a + bgRgb.r * (1 - a))
  const g = Math.round(fgRgb.g * a + bgRgb.g * (1 - a))
  const b = Math.round(fgRgb.b * a + bgRgb.b * (1 - a))
  return tinycolor({ r, g, b }).toHexString().toLowerCase()
}

export const normalizeTemplateId = (raw?: string, fallbackDark?: boolean): string => {
  const cleaned = String(raw || '').trim()
  if (!cleaned) return fallbackDark ? 'gen_101' : 'gen_121'
  let id = cleaned
  const slash = id.lastIndexOf('/')
  if (slash >= 0) id = id.slice(slash + 1)
  if (id.toLowerCase().endsWith('.json')) id = id.slice(0, -5)
  return id || (fallbackDark ? 'gen_101' : 'gen_121')
}

export const resolveBrandKitFonts = (
  brandKit?: BrandKitConfig | null,
  fallbackHeading = 'Inter',
  fallbackBody = 'Inter',
): { headingFont: string; bodyFont: string } => {
  const pairing = brandKit?.fontPairingId
    ? FONT_PAIRINGS.find(item => item.id === brandKit.fontPairingId)
    : undefined
  const headingFont = (brandKit?.headingFont || pairing?.headingFont || fallbackHeading || 'Inter').trim()
  const bodyFont = (brandKit?.bodyFont || pairing?.bodyFont || fallbackBody || headingFont || 'Inter').trim()
  return { headingFont, bodyFont }
}

const extractTemplateFonts = (template?: VectorTemplateJSON | null): { headingFont: string; bodyFont: string } => {
  const body = String(template?.theme?.fontName || '').trim() || 'Inter'
  const cover = template?.slides?.find(sl => sl.type === 'cover')
  const titleEl = cover?.elements?.find(el => el.type === 'text' && el.textType === 'title') as PPTTextElement | undefined
  const heading = String(titleEl?.defaultFontName || '').trim() || body
  return { headingFont: heading, bodyFont: body }
}

interface TemplateColorRoles {
  bg: string
  surface: string
  primary: string
  accent: string
  text: string
}

const extractTemplateColorRoles = (template?: VectorTemplateJSON | null): TemplateColorRoles => {
  const bg = validHex(template?.theme?.backgroundColor) || '#ffffff'
  const primary = validHex(template?.theme?.themeColors?.[0]) || '#38bdf8'
  const accent = validHex(template?.theme?.themeColors?.[1]) || primary
  const text = validHex(template?.theme?.fontColor) || (tinycolor(bg).isDark() ? '#f8fafc' : '#0f172a')
  let surface = ''
  const multiContent = template?.slides?.find(
    sl => sl.type === 'content' && sl.elements.filter(el => el.type === 'text' && el.textType === 'item').length >= 2,
  )
  if (multiContent) {
    for (const el of multiContent.elements) {
      if (el.type === 'shape' && (el.opacity === undefined || el.opacity >= 0.85) && el.width >= 150 && el.height >= 150) {
        const fill = validHex(el.fill)
        if (fill && fill !== bg && fill !== primary && fill !== accent) {
          surface = fill
          break
        }
      }
    }
  }
  return { bg, surface, primary, accent, text }
}

const resolveMergedTheme = (
  baseTheme?: Partial<SlideTheme> | null,
  brandKit?: BrandKitConfig | null,
  templateFonts?: { headingFont: string; bodyFont: string },
): { theme: SlideTheme; headingFont: string; bodyFont: string } => {
  const baseBg = validHex(baseTheme?.backgroundColor) || (brandKit?.isDark ? '#102a43' : '#ffffff')
  const kitBg = validHex(brandKit?.backgroundColor)

  let backgroundColor = kitBg || baseBg
  if (!kitBg && typeof brandKit?.isDark === 'boolean') {
    const currentIsDark = tinycolor(backgroundColor).isDark()
    if (brandKit.isDark && !currentIsDark) backgroundColor = '#0f172a'
    if (!brandKit.isDark && currentIsDark) backgroundColor = '#ffffff'
  }

  const baseIsDark = tinycolor(baseBg).isDark()
  const isDark = tinycolor(backgroundColor).isDark()
  const basePrimary = validHex(baseTheme?.themeColors?.[0]) || (isDark ? '#38bdf8' : '#003a70')
  const baseAccent = validHex(baseTheme?.themeColors?.[1]) || (isDark ? '#f59e0b' : '#0f6b6e')
  const primary = validHex(brandKit?.primaryColor) || basePrimary
  const accent = validHex(brandKit?.accentColor) || baseAccent

  const extraColors = (baseTheme?.themeColors || [])
    .map(c => validHex(c))
    .filter(c => c && c !== primary && c !== accent)
  const themeColors = [primary, accent, ...extraColors].slice(0, 6)

  const desiredText = validHex(brandKit?.textColor)
    || (baseIsDark === isDark ? validHex(baseTheme?.fontColor) : '')
    || (isDark ? '#f8fafc' : '#0f172a')
  const fontColor = ensureContrast(desiredText, backgroundColor, 4.5)

  const { headingFont, bodyFont } = resolveBrandKitFonts(
    brandKit,
    templateFonts?.headingFont || baseTheme?.fontName || 'Inter',
    templateFonts?.bodyFont || baseTheme?.fontName || 'Inter',
  )

  return {
    theme: {
      backgroundColor,
      themeColors,
      fontColor,
      fontName: bodyFont,
      outline: baseTheme?.outline ? { ...baseTheme.outline } : { ...DEFAULT_OUTLINE },
      shadow: baseTheme?.shadow ? { ...baseTheme.shadow } : { ...DEFAULT_SHADOW },
    },
    headingFont,
    bodyFont,
  }
}

const cloneWithFreshIds = (slide: Slide): Slide => {
  const copy: Slide = JSON.parse(JSON.stringify(slide))
  copy.id = `nv-${nanoid(8)}`
  copy.elements = (copy.elements || []).map(el => ({
    ...el,
    id: `nve-${nanoid(8)}`,
  }))
  return copy
}

const scaleSlideGeometry = (slide: Slide, fromW: number, fromH: number, toW: number, toH: number): Slide => {
  if (Math.abs(fromW - toW) < 0.5 && Math.abs(fromH - toH) < 0.5) return slide
  const kx = toW / fromW
  const ky = toH / fromH
  return {
    ...slide,
    elements: slide.elements.map(el => {
      const scaled: any = {
        ...el,
        left: Math.round(el.left * kx * 10) / 10,
        top: Math.round(el.top * ky * 10) / 10,
        width: Math.round(el.width * kx * 10) / 10,
      }
      if ('height' in el && typeof el.height === 'number') {
        scaled.height = Math.round(el.height * ky * 10) / 10
      }
      return scaled as PPTElement
    }),
  }
}

const remapTemplateSlideColors = (
  slide: Slide,
  oldRoles: TemplateColorRoles,
  tokens: LayoutTokens,
): Slide => {
  const next: Slide = JSON.parse(JSON.stringify(slide))
  const bgChanged = !colorsEqual(oldRoles.bg, tokens.bgHex)
  const oldIsDark = tinycolor(oldRoles.bg).isDark()
  const nextIsDark = tinycolor(tokens.bgHex).isDark()
  const polarityFlipped = oldIsDark !== nextIsDark
  const primaryChanged = !colorsEqual(oldRoles.primary, tokens.badgeFill)
  const accentChanged = !colorsEqual(oldRoles.accent, tokens.secondaryBadgeFill)

  if (bgChanged) {
    next.background = { type: 'solid', color: tokens.bgHex }
  }
  if (!bgChanged && !primaryChanged && !accentChanged) {
    return next
  }

  const oldPrimaryHsl = tinycolor(oldRoles.primary).toHsl()

  const remapShapeHex = (rawColor: string): string => {
    const fill = validHex(rawColor)
    if (!fill) return rawColor
    if (colorsEqual(fill, oldRoles.primary)) return tokens.badgeFill
    if (colorsEqual(fill, oldRoles.accent)) return tokens.secondaryBadgeFill
    if (oldRoles.surface && colorsEqual(fill, oldRoles.surface)) return tokens.surfaceColor
    if (colorsEqual(fill, oldRoles.bg)) return tokens.bgHex

    const tc = tinycolor(fill)
    if (primaryChanged && tc.isValid() && oldPrimaryHsl.s >= 0.15) {
      const hsl = tc.toHsl()
      if (hsl.s >= 0.25 && hueDistance(hsl.h, oldPrimaryHsl.h) <= 28) {
        if (polarityFlipped && nextIsDark && tc.getLuminance() >= 0.45) {
          return tinycolor.mix(tokens.surfaceColor, tokens.badgeFill, 35).toHexString().toLowerCase()
        }
        if (polarityFlipped && !nextIsDark && tc.getLuminance() <= 0.15) {
          return tinycolor.mix(tokens.surfaceColor, tokens.badgeFill, 25).toHexString().toLowerCase()
        }
        const lDelta = hsl.l - oldPrimaryHsl.l
        if (Math.abs(lDelta) >= 0.06) {
          const targetHsl = tinycolor(tokens.badgeFill).toHsl()
          const nextL = Math.max(0.12, Math.min(0.92, targetHsl.l + lDelta))
          const shifted = tinycolor({ h: targetHsl.h, s: targetHsl.s, l: nextL }).toHexString().toLowerCase()
          if (!(polarityFlipped && nextIsDark && tinycolor(shifted).getLuminance() >= 0.55)) {
            return shifted
          }
        }
        return tokens.badgeFill
      }
    }

    if (polarityFlipped) {
      const lum = tc.getLuminance()
      if (nextIsDark && lum >= 0.65) return tokens.surfaceColor
      if (!nextIsDark && lum <= 0.12 && rgbChroma(fill) <= 0.35) return tokens.surfaceColor
    }

    return rawColor
  }

  next.elements = (next.elements || []).map(el => {
    if (el.type === 'shape') {
      const nextFill = el.fill ? remapShapeHex(el.fill) : el.fill
      let nextGradient = el.gradient
      if (el.gradient?.colors?.length && (bgChanged || primaryChanged || accentChanged)) {
        nextGradient = {
          ...el.gradient,
          colors: el.gradient.colors.map(stop => {
            let mapped = remapShapeHex(stop.color)
            if (polarityFlipped && nextIsDark) {
              const stopHex = validHex(mapped)
              if (stopHex && tinycolor(stopHex).getLuminance() >= 0.65) {
                mapped = colorsEqual(stop.color, oldRoles.bg) ? tokens.bgHex : tokens.surfaceColor
              }
            }
            return { ...stop, color: mapped }
          }),
        }
      }
      return {
        ...el,
        fill: nextFill,
        ...(nextGradient ? { gradient: nextGradient } : {}),
      }
    }
    return el
  })
  return next
}

const elementTextType = (el: PPTElement): TextType | undefined => {
  if (el.type === 'text') return el.textType
  if (el.type === 'shape' && el.text) {
    return el.text.type || (el as PPTShapeElement & { textType?: TextType }).textType
  }
  return undefined
}

const replaceShapeTextContent = (
  el: PPTShapeElement,
  nextText: string,
  opts: { color: string; font: string; bold?: boolean; minPx?: number },
): PPTShapeElement => {
  if (!el.text) return el
  const existingSizes = fontSizesPx(el.text.content || '')
  const size = Math.max(opts.minPx ?? 14, existingSizes[0] || 18)
  const lower = (el.text.content || '').toLowerCase()
  const align = lower.includes('text-align: center')
    ? 'center'
    : lower.includes('text-align: right')
      ? 'right'
      : 'left'
  const isBold = opts.bold ?? (lower.includes('<strong') || lower.includes('<b'))
  const lines = nextText.split('\n').map(l => l.trim()).filter(Boolean)
  const safeLines = lines.length ? lines : ['']
  const html = safeLines.map(line => {
    const escaped = escapeHtml(line)
    const inner = isBold ? `<strong>${escaped}</strong>` : escaped
    return `<p style="text-align: ${align};"><span style="font-size: ${size}px; color: ${opts.color}; font-family: ${opts.font};">${inner}</span></p>`
  }).join('')
  return {
    ...el,
    text: {
      ...el.text,
      defaultColor: opts.color,
      defaultFontName: opts.font,
      content: html,
    },
  }
}

const replaceTextElementContent = (
  el: PPTTextElement,
  nextText: string,
  opts: { color: string; font: string; bold?: boolean; minPx?: number },
): PPTTextElement => {
  const existingSizes = fontSizesPx(el.content || '')
  const size = Math.max(opts.minPx ?? 14, existingSizes[0] || 18)
  const lower = (el.content || '').toLowerCase()
  const align = lower.includes('text-align: center')
    ? 'center'
    : lower.includes('text-align: right')
      ? 'right'
      : 'left'
  const isBold = opts.bold ?? (lower.includes('<strong') || lower.includes('<b'))
  const lines = nextText.split('\n').map(l => l.trim()).filter(Boolean)
  const safeLines = lines.length ? lines : ['']
  const html = safeLines.map(line => {
    const escaped = escapeHtml(line)
    const inner = isBold ? `<strong>${escaped}</strong>` : escaped
    return `<p style="text-align: ${align};"><span style="font-size: ${size}px; color: ${opts.color}; font-family: ${opts.font};">${inner}</span></p>`
  }).join('')
  return {
    ...el,
    defaultColor: opts.color,
    defaultFontName: opts.font,
    content: html,
  }
}

const centerInside = (el: { left: number; top: number; width: number; height: number }, shape: PPTShapeElement): boolean => {
  const cx = el.left + el.width / 2
  const cy = el.top + el.height / 2
  return cx >= shape.left && cx <= shape.left + shape.width && cy >= shape.top && cy <= shape.top + shape.height
}

const slideBackgroundHex = (bg: SlideBackground | undefined, fallback: string): string => {
  if (bg?.type === 'solid') {
    const hex = validHex(bg.color)
    if (hex) return hex
  }
  if (bg?.type === 'gradient' && bg.gradient?.colors?.length) {
    const hex = validHex(bg.gradient.colors[0]?.color)
    if (hex) return hex
  }
  return validHex(fallback) || '#ffffff'
}

const surfaceBehindText = (
  el: PPTElement,
  precedingElements: PPTElement[],
  slideBgHex: string,
): string => {
  let surface = validHex(slideBgHex) || '#ffffff'
  const height = 'height' in el && typeof el.height === 'number' ? el.height : 40
  const box = { left: el.left, top: el.top, width: el.width, height }
  for (let i = 0; i < precedingElements.length; i++) {
    const candidate = precedingElements[i]
    if (candidate.type === 'shape' && centerInside(box, candidate)) {
      const color = candidate.gradient?.colors?.[0]?.color || candidate.fill
      const opacity = typeof candidate.opacity === 'number' ? candidate.opacity : 1
      if (color) surface = alphaCompositeHex(color, surface, opacity)
    }
  }
  if (el.type === 'text' && el.fill) {
    const opacity = typeof el.opacity === 'number' ? el.opacity : 1
    surface = alphaCompositeHex(el.fill, surface, opacity)
  }
  else if (el.type === 'shape') {
    const color = el.gradient?.colors?.[0]?.color || el.fill
    const opacity = typeof el.opacity === 'number' ? el.opacity : 1
    if (color) surface = alphaCompositeHex(color, surface, opacity)
  }
  return surface
}

const enforceDeckReadability = (slides: Slide[], theme: SlideTheme, minFontPx = 14): Slide[] => {
  const themeBg = validHex(theme.backgroundColor) || '#ffffff'
  const themeIsDark = tinycolor(themeBg).isDark()

  return slides.map(slide => {
    const next: Slide = JSON.parse(JSON.stringify(slide))
    if (isImportedFlatSlide(next)) return next
    const curBg = slideBackgroundHex(next.background, themeBg)
    // Dark themes must never accidentally emit white/light solid slides
    if (themeIsDark && !tinycolor(curBg).isDark() && (!next.background || next.background.type === 'solid')) {
      next.background = { type: 'solid', color: themeBg }
    }
    const bgHex = slideBackgroundHex(next.background, themeBg)
    const els = next.elements || []

    for (let i = 0; i < els.length; i++) {
      const el = els[i]
      if (el.type === 'text') {
        const surface = surfaceBehindText(el, els.slice(0, i), bgHex)
        const currentColor = validHex(cssColorOf(el.content || '')) || validHex(el.defaultColor) || theme.fontColor
        const safeColor = ensureContrast(currentColor, surface, 4.5)
        el.defaultColor = safeColor
        if (el.content) {
          let html = enforceMinFontSizePx(el.content, minFontPx)
          html = replaceInlineColors(html, c => ensureContrast(c, surface, 4.5, safeColor))
          if (!cssColorOf(html)) html = setCssColor(html, safeColor)
          el.content = html
        }
      }
      else if (el.type === 'shape' && el.text) {
        const surface = surfaceBehindText(el, els.slice(0, i), bgHex)
        const currentColor = validHex(cssColorOf(el.text.content || '')) || validHex(el.text.defaultColor) || theme.fontColor
        const safeColor = ensureContrast(currentColor, surface, 4.5)
        el.text.defaultColor = safeColor
        if (el.text.content) {
          let html = enforceMinFontSizePx(el.text.content, minFontPx)
          html = replaceInlineColors(html, c => ensureContrast(c, surface, 4.5, safeColor))
          el.text.content = html
        }
      }
      else if (el.type === 'table' && Array.isArray(el.data)) {
        for (const row of el.data) {
          for (const cell of row) {
            if (!cell.style) cell.style = {}
            const cellSurface = validHex(cell.style.backcolor) || bgHex
            const cellColor = validHex(cell.style.color) || theme.fontColor
            cell.style.color = ensureContrast(cellColor, cellSurface, 4.5)
            if (cell.style.fontsize) {
              const raw = String(cell.style.fontsize).trim().toLowerCase()
              const num = Number(raw.endsWith('px') ? raw.slice(0, -2) : raw)
              if (Number.isFinite(num) && num > 0 && num < minFontPx) {
                cell.style.fontsize = `${minFontPx}px`
              }
            }
          }
        }
      }
      else if (el.type === 'chart') {
        const surface = validHex(el.fill) || bgHex
        el.textColor = ensureContrast(el.textColor || theme.fontColor, surface, 4.5)
      }
    }

    return next
  })
}

const splitBulletToItem = (raw: string): SlideOutlineItem => {
  const text = raw.trim()
  const sepIdx = text.indexOf(':')
  const zhSepIdx = text.indexOf('：')
  const cut = sepIdx > 0 && (zhSepIdx < 0 || sepIdx < zhSepIdx) ? sepIdx : zhSepIdx
  if (cut > 0 && cut <= 56 && cut < text.length - 2) {
    return {
      heading: text.slice(0, cut).trim(),
      body: text.slice(cut + 1).trim(),
    }
  }
  return { heading: text, body: '' }
}

const normalizeOutlineItems = (spec: VectorOutlineSlide): SlideOutlineItem[] => {
  const out: SlideOutlineItem[] = []
  if (spec.items?.length) {
    for (const item of spec.items) {
      const heading = String(item.heading || item.title || '').trim()
      const bullets = (item.bullets || []).map(b => String(b || '').trim()).filter(Boolean)
      const body = String(item.body || item.text || (bullets.length ? bullets.join('\n') : '')).trim()
      if (!heading && !body) continue
      out.push({
        heading: heading || body,
        body: heading ? body : '',
        ...(bullets.length > 1 ? { bullets } : {}),
      })
    }
  }
  if (spec.bullets?.length) {
    for (const bullet of spec.bullets) {
      const trimmed = String(bullet || '').trim()
      if (!trimmed) continue
      out.push(splitBulletToItem(trimmed))
    }
  }
  return out
}

const isSwitchableLayout = (layoutId?: string): boolean => {
  if (!layoutId) return false
  return (SWITCHABLE_LAYOUT_IDS as readonly string[]).includes(layoutId)
}

const buildNativeCoverSlide = (
  templateSlides: Slide[],
  oldRoles: TemplateColorRoles,
  tokens: LayoutTokens,
  headingFont: string,
  bodyFont: string,
  title: string,
  subtitle: string,
  W: number,
  H: number,
  fromW: number,
  fromH: number,
  kickerText = '',
): Slide => {
  const tplCover = templateSlides.find(sl => sl.type === 'cover')
  if (tplCover) {
    const cloned = scaleSlideGeometry(
      remapTemplateSlideColors(cloneWithFreshIds(tplCover), oldRoles, tokens),
      fromW,
      fromH,
      W,
      H,
    )
    const kicker = kickerText.trim()
    const useKicker = kicker.length > 0 && kicker.length <= 16
    const nextEls: PPTElement[] = []
    for (const el of cloned.elements) {
      if (el.name === 'cover-eyebrow-bg' || el.name === 'cover-eyebrow-text') {
        if (!useKicker) continue
        if (el.type === 'text') {
          const pillFill = tokens.secondaryBadgeFill || tokens.badgeFill
          const fg = ensureContrast(el.defaultColor || '#ffffff', pillFill, 4.5)
          nextEls.push(replaceTextElementContent(el, kicker.toUpperCase(), { color: fg, font: headingFont, bold: true, minPx: 11 }))
        }
        else {
          nextEls.push(el)
        }
      }
      else if (el.type === 'text' && el.textType === 'title') {
        const surface = surfaceBehindText(el, nextEls, tokens.bgHex)
        const color = ensureContrast(tokens.textOnBg, surface, 4.5)
        nextEls.push(replaceTextElementContent(el, title, { color, font: headingFont, bold: true, minPx: 28 }))
      }
      else if (el.type === 'text' && (el.textType === 'content' || el.textType === 'subtitle')) {
        if (subtitle.trim()) {
          const surface = surfaceBehindText(el, nextEls, tokens.bgHex)
          const primaryInk = ensureContrast(tokens.textOnBg, surface, 4.5)
          const color = ensureContrast(tokens.mutedOnBg, surface, 4.5, primaryInk)
          nextEls.push(replaceTextElementContent(el, subtitle, { color, font: bodyFont, bold: false, minPx: 16 }))
        }
      }
      else {
        nextEls.push(el)
      }
    }
    cloned.elements = nextEls
    return cloned
  }

  const fallback = buildThemeLayouts(
    {
      backgroundColor: tokens.bgHex,
      themeColors: tokens.palette,
      fontColor: tokens.textOnBg,
      fontName: bodyFont,
      outline: DEFAULT_OUTLINE,
      shadow: DEFAULT_SHADOW,
    },
    tokens.baseBackground,
    { viewportSize: W, viewportRatio: H / W },
  ).find(item => item.id === 'title-cover')!.slide

  const cloned = cloneWithFreshIds(fallback)
  cloned.elements = cloned.elements.map(el => {
    if (el.type === 'text' && el.textType === 'title') {
      return replaceTextElementContent(el, title, { color: tokens.textOnBg, font: headingFont, bold: true, minPx: 32 })
    }
    if (el.type === 'text' && el.textType === 'subtitle') {
      return replaceTextElementContent(el, subtitle, { color: tokens.mutedOnBg, font: bodyFont, bold: false, minPx: 18 })
    }
    return el
  }).filter(el => !(el.type === 'text' && el.textType === 'subtitle' && !subtitle.trim()))
  return cloned
}

const buildNativeContentsSlide = (
  templateSlides: Slide[],
  oldRoles: TemplateColorRoles,
  tokens: LayoutTokens,
  headingFont: string,
  bodyFont: string,
  agendaItems: string[],
  W: number,
  H: number,
  fromW: number,
  fromH: number,
): Slide | null => {
  const capped = agendaItems.slice(0, 6)
  if (capped.length < 2) return null
  const matching = templateSlides.find(
    sl => sl.type === 'contents' && sl.elements.filter(el => elementTextType(el) === 'item').length === capped.length,
  ) || templateSlides.find(sl => sl.type === 'contents')

  let cloned: Slide
  if (matching) {
    cloned = scaleSlideGeometry(
      remapTemplateSlideColors(cloneWithFreshIds(matching), oldRoles, tokens),
      fromW,
      fromH,
      W,
      H,
    )
  }
  else {
    const fallbackAgenda = buildThemeLayouts(
      {
        backgroundColor: tokens.bgHex,
        themeColors: tokens.palette,
        fontColor: tokens.textOnBg,
        fontName: bodyFont,
        outline: DEFAULT_OUTLINE,
        shadow: DEFAULT_SHADOW,
      },
      tokens.baseBackground,
      { viewportSize: W, viewportRatio: H / W },
    ).find(item => item.id === 'agenda')?.slide
    if (!fallbackAgenda) return null
    cloned = cloneWithFreshIds(fallbackAgenda)
  }

  const itemEls = cloned.elements
    .filter((el): el is PPTTextElement | PPTShapeElement => elementTextType(el) === 'item')
    .sort((a, b) => a.top - b.top || a.left - b.left)
  const numEls = cloned.elements
    .filter((el): el is PPTTextElement | PPTShapeElement => elementTextType(el) === 'itemNumber')
    .sort((a, b) => a.top - b.top || a.left - b.left)

  const itemOrder = new Map(itemEls.map((el, idx) => [el.id, idx]))
  const numOrder = new Map(numEls.map((el, idx) => [el.id, idx]))
  const droppedCenterYs = itemEls
    .filter((_, idx) => idx >= capped.length)
    .map(el => el.top + el.height / 2)
  const badgeText = tokens.badgeText

  const keptElements: PPTElement[] = []
  for (const el of cloned.elements) {
    if (itemOrder.has(el.id)) {
      const idx = itemOrder.get(el.id)!
      if (idx >= capped.length) continue
      const label = capped[idx] || ''
      if (el.type === 'text') {
        const surface = surfaceBehindText(el, keptElements, tokens.bgHex)
        const textColor = ensureContrast(tokens.textOnBg, surface, 4.5)
        keptElements.push(replaceTextElementContent(el, label, { color: textColor, font: bodyFont, bold: false, minPx: 16 }))
      }
      else if (el.type === 'shape') {
        const surface = surfaceBehindText(el, keptElements, tokens.bgHex)
        const textColor = ensureContrast(el.text?.defaultColor || tokens.textOnBg, surface, 4.5)
        keptElements.push(replaceShapeTextContent(el, label, { color: textColor, font: bodyFont, bold: false, minPx: 16 }))
      }
      continue
    }
    if (numOrder.has(el.id)) {
      const idx = numOrder.get(el.id)!
      if (idx >= capped.length) continue
      const numLabel = String(idx + 1).padStart(2, '0')
      if (el.type === 'text') {
        const surface = surfaceBehindText(el, keptElements, tokens.bgHex)
        const numColor = colorsEqual(surface, tokens.badgeFill)
          ? tokens.badgeText
          : ensureContrast(tokens.accentOnBg, surface, 4.5, tokens.textOnBg)
        keptElements.push(replaceTextElementContent(el, numLabel, {
          color: numColor,
          font: headingFont,
          bold: true,
          minPx: 15,
        }))
      }
      else if (el.type === 'shape') {
        const surface = surfaceBehindText(el, keptElements, tokens.bgHex)
        const numColor = ensureContrast(el.text?.defaultColor || badgeText, surface, 4.5)
        keptElements.push(replaceShapeTextContent(el, numLabel, {
          color: numColor,
          font: headingFont,
          bold: true,
          minPx: 15,
        }))
      }
      continue
    }
    if (el.type === 'shape' && droppedCenterYs.length && !el.lock) {
      const cy = el.top + el.height / 2
      if (el.height <= H * 0.25 && droppedCenterYs.some(dy => Math.abs(cy - dy) <= 44 * (H / 562.5))) {
        continue
      }
    }
    keptElements.push(el)
  }

  cloned.elements = keptElements
  return cloned
}

const buildNativeTransitionSlide = (
  templateSlides: Slide[],
  oldRoles: TemplateColorRoles,
  tokens: LayoutTokens,
  headingFont: string,
  bodyFont: string,
  partNum: number,
  title: string,
  subtitle: string,
  W: number,
  H: number,
  fromW: number,
  fromH: number,
): Slide => {
  const hasSubtitle = Boolean(subtitle.trim())
  const tplTrans = (hasSubtitle
    ? templateSlides.find(
        sl => sl.type === 'transition'
          && sl.elements.some(el => elementTextType(el) === 'content' || elementTextType(el) === 'subtitle'),
      )
    : undefined)
    || templateSlides.find(sl => sl.type === 'transition')
  if (tplTrans) {
    const cloned = scaleSlideGeometry(
      remapTemplateSlideColors(cloneWithFreshIds(tplTrans), oldRoles, tokens),
      fromW,
      fromH,
      W,
      H,
    )
    const nextEls: PPTElement[] = []
    for (const el of cloned.elements) {
      const role = elementTextType(el)
      if (role === 'partNumber') {
        const partLabel = String(partNum).padStart(2, '0')
        const surface = surfaceBehindText(el, nextEls, tokens.bgHex)
        if (el.type === 'text') {
          const numColor = ensureContrast(tokens.accentOnBg, surface, 4.5, ensureContrast(tokens.textOnBg, surface, 4.5))
          nextEls.push(replaceTextElementContent(el, partLabel, {
            color: numColor,
            font: headingFont,
            bold: true,
            minPx: 40,
          }))
        }
        else if (el.type === 'shape') {
          const numColor = ensureContrast(el.text?.defaultColor || tokens.badgeText, surface, 4.5)
          nextEls.push(replaceShapeTextContent(el, partLabel, {
            color: numColor,
            font: headingFont,
            bold: true,
            minPx: 28,
          }))
        }
      }
      else if (role === 'title') {
        const surface = surfaceBehindText(el, nextEls, tokens.bgHex)
        if (el.type === 'text') {
          const titleColor = ensureContrast(tokens.textOnBg, surface, 4.5)
          nextEls.push(replaceTextElementContent(el, title, {
            color: titleColor,
            font: headingFont,
            bold: true,
            minPx: 28,
          }))
        }
        else if (el.type === 'shape') {
          const titleColor = ensureContrast(el.text?.defaultColor || tokens.textOnBg, surface, 4.5)
          nextEls.push(replaceShapeTextContent(el, title, {
            color: titleColor,
            font: headingFont,
            bold: true,
            minPx: 24,
          }))
        }
      }
      else if (el.type === 'text' && (role === 'content' || role === 'subtitle')) {
        if (subtitle.trim()) {
          const surface = surfaceBehindText(el, nextEls, tokens.bgHex)
          const primaryInk = ensureContrast(tokens.textOnBg, surface, 4.5)
          const subColor = ensureContrast(tokens.mutedOnBg, surface, 4.5, primaryInk)
          nextEls.push(replaceTextElementContent(el, subtitle, {
            color: subColor,
            font: bodyFont,
            bold: false,
            minPx: 16,
          }))
        }
      }
      else {
        nextEls.push(el)
      }
    }
    cloned.elements = nextEls
    return cloned
  }

  const fallback = buildThemeLayouts(
    {
      backgroundColor: tokens.bgHex,
      themeColors: tokens.palette,
      fontColor: tokens.textOnBg,
      fontName: bodyFont,
      outline: DEFAULT_OUTLINE,
      shadow: DEFAULT_SHADOW,
    },
    tokens.baseBackground,
    { viewportSize: W, viewportRatio: H / W },
  ).find(item => item.id === 'section-divider')!.slide

  const cloned = cloneWithFreshIds(fallback)
  cloned.elements = cloned.elements.map(el => {
    if (el.type === 'text' && el.textType === 'partNumber') {
      return replaceTextElementContent(el, String(partNum).padStart(2, '0'), { color: tokens.accentOnBg, font: headingFont, bold: true, minPx: 40 })
    }
    if (el.type === 'text' && el.textType === 'title') {
      return replaceTextElementContent(el, title, { color: tokens.textOnBg, font: headingFont, bold: true, minPx: 28 })
    }
    if (el.type === 'text' && el.textType === 'subtitle') {
      return replaceTextElementContent(el, subtitle, { color: tokens.mutedOnBg, font: bodyFont, bold: false, minPx: 16 })
    }
    return el
  }).filter(el => !(el.type === 'text' && el.textType === 'subtitle' && !subtitle.trim()))
  return cloned
}

const buildNativeEndSlide = (
  templateSlides: Slide[],
  oldRoles: TemplateColorRoles,
  tokens: LayoutTokens,
  headingFont: string,
  bodyFont: string,
  title: string,
  subtitle: string,
  W: number,
  H: number,
  fromW: number,
  fromH: number,
): Slide => {
  const hasSubtitle = Boolean(subtitle.trim())
  const tplEnd = (hasSubtitle
    ? templateSlides.find(
        sl => sl.type === 'end'
          && sl.elements.some(el => elementTextType(el) === 'content' || elementTextType(el) === 'subtitle'),
      )
    : undefined)
    || templateSlides.find(sl => sl.type === 'end')
  if (tplEnd) {
    const cloned = scaleSlideGeometry(
      remapTemplateSlideColors(cloneWithFreshIds(tplEnd), oldRoles, tokens),
      fromW,
      fromH,
      W,
      H,
    )
    const isDecorativeEndEyebrow = (el: PPTTextElement): boolean => {
      const plain = stripHtmlTags(el.content || '').trim().toUpperCase()
      return plain === 'THANKS' || plain === '-THANKS-'
    }
    const texts = cloned.elements
      .filter((el): el is PPTTextElement => el.type === 'text')
      .sort((a, b) => a.top - b.top)
    const explicitTitle = texts.find(el => el.textType === 'title')
    const explicitSubtitle = texts.find(el => el.textType === 'content' || el.textType === 'subtitle')
    const nonEyebrowTexts = texts.filter(el => !isDecorativeEndEyebrow(el))
    const primaryTextId = explicitTitle?.id || nonEyebrowTexts[0]?.id || texts[0]?.id
    const secondaryTextId = explicitSubtitle?.id
      || nonEyebrowTexts.find(el => el.id !== primaryTextId)?.id
    const nextEls: PPTElement[] = []
    for (const el of cloned.elements) {
      if (el.type === 'text' && el.id === primaryTextId) {
        const surface = surfaceBehindText(el, nextEls, tokens.bgHex)
        const color = ensureContrast(tokens.textOnBg, surface, 4.5)
        nextEls.push(replaceTextElementContent(el, title, { color, font: headingFont, bold: true, minPx: 32 }))
      }
      else if (el.type === 'text' && el.id === secondaryTextId) {
        if (subtitle.trim()) {
          const surface = surfaceBehindText(el, nextEls, tokens.bgHex)
          const primaryInk = ensureContrast(tokens.textOnBg, surface, 4.5)
          const color = ensureContrast(tokens.mutedOnBg, surface, 4.5, primaryInk)
          nextEls.push(replaceTextElementContent(el, subtitle, { color, font: bodyFont, bold: false, minPx: 18 }))
        }
      }
      else {
        nextEls.push(el)
      }
    }
    cloned.elements = nextEls
    return cloned
  }

  const fallback = buildThemeLayouts(
    {
      backgroundColor: tokens.bgHex,
      themeColors: tokens.palette,
      fontColor: tokens.textOnBg,
      fontName: bodyFont,
      outline: DEFAULT_OUTLINE,
      shadow: DEFAULT_SHADOW,
    },
    tokens.baseBackground,
    { viewportSize: W, viewportRatio: H / W },
  ).find(item => item.id === 'closing')!.slide
  const cloned = cloneWithFreshIds(fallback)
  cloned.elements = cloned.elements.map(el => {
    if (el.type === 'text' && el.textType === 'title') {
      return replaceTextElementContent(el, title, { color: tokens.textOnBg, font: headingFont, bold: true, minPx: 32 })
    }
    if (el.type === 'text' && el.textType === 'subtitle') {
      return replaceTextElementContent(el, subtitle, { color: tokens.mutedOnBg, font: bodyFont, bold: false, minPx: 18 })
    }
    return el
  }).filter(el => !(el.type === 'text' && el.textType === 'subtitle' && !subtitle.trim()))
  return cloned
}

const buildNativeMotifContentSlide = (
  templateSlides: Slide[],
  oldRoles: TemplateColorRoles,
  tokens: LayoutTokens,
  headingFont: string,
  bodyFont: string,
  title: string,
  items: SlideOutlineItem[],
  W: number,
  H: number,
  fromW: number,
  fromH: number,
  contentIdx = 0,
): Slide | null => {
  if (items.length > 4) return null
  const count = Math.max(1, items.length)
  const matches = count === 1
    ? templateSlides.filter(
        sl => sl.type === 'content'
          && sl.elements.some(el => elementTextType(el) === 'content')
          && !sl.elements.some(el => elementTextType(el) === 'item'),
      )
    : templateSlides.filter(
        sl => sl.type === 'content'
          && sl.elements.filter(el => elementTextType(el) === 'item').length === count,
      )
  if (!matches.length) return null
  const tplContent = matches[contentIdx % matches.length]

  const cloned = scaleSlideGeometry(
    remapTemplateSlideColors(cloneWithFreshIds(tplContent), oldRoles, tokens),
    fromW,
    fromH,
    W,
    H,
  )

  const compareItemPos = (a: { left: number; top: number }, b: { left: number; top: number }) =>
    (Math.abs(a.left - b.left) < 30 ? a.top - b.top : a.left - b.left)

  const itemTitles = cloned.elements
    .filter((el): el is PPTTextElement | PPTShapeElement => elementTextType(el) === 'itemTitle')
    .sort(compareItemPos)
  const itemBodies = cloned.elements
    .filter((el): el is PPTTextElement => el.type === 'text' && el.textType === 'item')
    .sort(compareItemPos)

  const titleIdxMap = new Map(itemTitles.map((el, idx) => [el.id, idx]))
  const bodyIdxMap = new Map(itemBodies.map((el, idx) => [el.id, idx]))

  cloned.elements = cloned.elements.map((el, idx) => {
    const preceding = cloned.elements.slice(0, idx)
    if (el.type === 'shape' && titleIdxMap.has(el.id)) {
      const item = items[titleIdxMap.get(el.id)!]
      const surface = surfaceBehindText(el, preceding, tokens.bgHex)
      const fg = ensureContrast(el.text?.defaultColor || tokens.textOnCard, surface, 4.5)
      return replaceShapeTextContent(el, item?.heading || '', { color: fg, font: headingFont, bold: true, minPx: 16 })
    }
    if (el.type !== 'text') return el
    const surface = surfaceBehindText(el, preceding, tokens.bgHex)
    const primaryInk = ensureContrast(tokens.textOnBg, surface, 4.5)
    const bodyInk = ensureContrast(tokens.mutedOnBg, surface, 4.5, primaryInk)
    if (el.textType === 'title') {
      return replaceTextElementContent(el, title, { color: primaryInk, font: headingFont, bold: true, minPx: 24 })
    }
    if (el.textType === 'content' && count === 1) {
      const first = items[0]
      const text = first
        ? (first.body ? `${first.heading}\n${first.body}` : first.heading)
        : ''
      return replaceTextElementContent(el, text, { color: primaryInk, font: bodyFont, bold: false, minPx: 16 })
    }
    if (titleIdxMap.has(el.id)) {
      const item = items[titleIdxMap.get(el.id)!]
      return replaceTextElementContent(el, item?.heading || '', { color: primaryInk, font: headingFont, bold: true, minPx: 16 })
    }
    if (bodyIdxMap.has(el.id)) {
      const item = items[bodyIdxMap.get(el.id)!]
      const bodyText = item?.bullets?.length
        ? item.bullets.map(b => `• ${b}`).join('\n')
        : (item?.body || (itemTitles.length ? '' : (item?.heading || '')))
      return replaceTextElementContent(el, bodyText, { color: bodyInk, font: bodyFont, bold: false, minPx: 14 })
    }
    return el
  })
  return cloned
}

/** Extract a subtle, non-overlapping decorative edge accent from the template's content slide for visual continuity. */
const buildSubtleMotifAccent = (
  templateSlides: Slide[],
  tokens: LayoutTokens,
  W: number,
  H: number,
): PPTShapeElement[] => {
  const tplContent = templateSlides.find(sl => sl.type === 'content')
  if (!tplContent) return []
  const shapes = tplContent.elements.filter((el): el is PPTShapeElement => el.type === 'shape' && Boolean(el.lock))
  const hasLeftEdge = shapes.some(s => s.left <= 2 && s.width <= 32 && s.height >= 400)
  if (hasLeftEdge) {
    return [{
      type: 'shape',
      id: `nvm-${nanoid(6)}`,
      left: 0,
      top: 0,
      width: Math.round(12 * (W / 1000) * 10) / 10,
      height: H,
      viewBox: [200, 200],
      path: RECT_PATH,
      fill: tokens.badgeFill,
      fixedRatio: false,
      rotate: 0,
      lock: true,
    }]
  }
  const hasTopEdge = shapes.some(s => s.top <= 2 && s.height <= 24 && s.width >= 900)
  if (hasTopEdge) {
    return [{
      type: 'shape',
      id: `nvm-${nanoid(6)}`,
      left: 0,
      top: 0,
      width: W,
      height: Math.round(10 * (H / 562.5) * 10) / 10,
      viewBox: [200, 200],
      path: RECT_PATH,
      fill: tokens.badgeFill,
      fixedRatio: false,
      rotate: 0,
      lock: true,
    }]
  }
  return []
}

const buildExplicitTableSlide = (
  title: string,
  subtitle: string | undefined,
  table: VectorOutlineTable,
  tokens: LayoutTokens,
  headingFont: string,
  bodyFont: string,
  W: number,
  H: number,
): Slide => {
  const sx = (x: number) => Math.round(x * (W / 1000) * 10) / 10
  const sy = (y: number) => Math.round(y * (H / 562.5) * 10) / 10
  const fs = (px: number) => Math.max(14, Math.round(px * Math.min(W / 1000, H / 562.5)))
  const headers = table.headers.slice(0, 6)
  const colCount = Math.max(1, headers.length)
  const colWidths = colCount === 1
    ? [1]
    : (() => {
        const firstW = colCount === 2 ? 0.34 : 0.26
        const restW = Math.round(((1 - firstW) / (colCount - 1)) * 1000) / 1000
        return [firstW, ...Array.from({ length: colCount - 1 }, () => restW)]
      })()

  const makeCell = (text: string, opts: { backcolor: string; color: string; bold?: boolean; size: number; align: 'left' | 'center' }): TableCell => ({
    id: `nvt-${nanoid(6)}`,
    colspan: 1,
    rowspan: 1,
    text,
    style: {
      backcolor: opts.backcolor,
      color: ensureContrast(opts.color, opts.backcolor, 4.5),
      bold: Boolean(opts.bold),
      fontsize: `${fs(opts.size)}px`,
      fontname: opts.bold ? headingFont : bodyFont,
      align: opts.align,
      vAlign: 'middle',
    },
  })

  const bodyRows = table.rows.slice(0, 7)
  const data: TableCell[][] = [
    headers.map((h, ci) => makeCell(h, {
      backcolor: tokens.badgeFill,
      color: tokens.badgeText,
      bold: true,
      size: 15,
      align: ci === 0 ? 'left' : 'center',
    })),
    ...bodyRows.map((row, ri) => {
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

  const headerH = sy(52)
  const rowH = sy(Math.min(72, Math.max(40, Math.floor(320 / Math.max(1, bodyRows.length)))))
  const rowHeights = [headerH, ...bodyRows.map(() => rowH)]
  const totalHeight = rowHeights.reduce((sum, h) => sum + h, 0)

  const elements: PPTElement[] = [
    {
      type: 'text',
      id: `nvh-${nanoid(6)}`,
      left: sx(60),
      top: sy(subtitle ? 26 : 38),
      width: sx(880),
      height: sy(46),
      rotate: 0,
      defaultFontName: headingFont,
      defaultColor: tokens.textOnBg,
      lineHeight: 1.2,
      textType: 'title',
      content: `<p><span style="font-size: ${fs(26)}px; color: ${tokens.textOnBg}; font-family: ${headingFont};"><strong>${escapeHtml(title)}</strong></span></p>`,
    },
    ...(subtitle
      ? [{
          type: 'text' as const,
          id: `nvs-${nanoid(6)}`,
          left: sx(60),
          top: sy(72),
          width: sx(880),
          height: sy(26),
          rotate: 0,
          defaultFontName: bodyFont,
          defaultColor: tokens.mutedOnBg,
          lineHeight: 1.25,
          textType: 'subtitle' as const,
          content: `<p><span style="font-size: ${fs(14)}px; color: ${tokens.mutedOnBg}; font-family: ${bodyFont};">${escapeHtml(subtitle)}</span></p>`,
        }]
      : []),
    {
      type: 'shape',
      id: `nvr-${nanoid(6)}`,
      left: sx(60),
      top: sy(subtitle ? 102 : 92),
      width: sx(64),
      height: sy(4),
      rotate: 0,
      viewBox: [sx(64), sy(4)],
      path: roundedRectPath(sx(64), sy(4), 2),
      fill: tokens.badgeFill,
      fixedRatio: false,
    },
    {
      type: 'table',
      id: `nvtb-${nanoid(6)}`,
      left: sx(60),
      top: sy(124),
      width: sx(880),
      height: totalHeight,
      rotate: 0,
      outline: { width: 1, style: 'solid', color: tokens.borderColor },
      colWidths,
      cellMinHeight: sy(36),
      rowHeights,
      data,
    } as PPTTableElement,
  ]

  return {
    id: `nv-${nanoid(8)}`,
    type: 'content',
    background: { type: 'solid', color: tokens.bgHex },
    elements,
  }
}

const buildExplicitKpiSlide = (
  title: string,
  subtitle: string | undefined,
  kpis: VectorOutlineKpi[],
  tokens: LayoutTokens,
  headingFont: string,
  bodyFont: string,
  W: number,
  H: number,
): Slide => {
  const sx = (x: number) => Math.round(x * (W / 1000) * 10) / 10
  const sy = (y: number) => Math.round(y * (H / 562.5) * 10) / 10
  const fs = (px: number) => Math.max(14, Math.round(px * Math.min(W / 1000, H / 562.5)))
  const list = kpis.slice(0, 4)
  const count = list.length
  const gap = 22
  const cardW = Math.floor((880 - gap * (count - 1)) / count)

  const elements: PPTElement[] = [
    {
      type: 'text',
      id: `nvh-${nanoid(6)}`,
      left: sx(60),
      top: sy(subtitle ? 26 : 38),
      width: sx(880),
      height: sy(46),
      rotate: 0,
      defaultFontName: headingFont,
      defaultColor: tokens.textOnBg,
      lineHeight: 1.2,
      textType: 'title',
      content: `<p><span style="font-size: ${fs(26)}px; color: ${tokens.textOnBg}; font-family: ${headingFont};"><strong>${escapeHtml(title)}</strong></span></p>`,
    },
    ...(subtitle
      ? [{
          type: 'text' as const,
          id: `nvs-${nanoid(6)}`,
          left: sx(60),
          top: sy(72),
          width: sx(880),
          height: sy(26),
          rotate: 0,
          defaultFontName: bodyFont,
          defaultColor: tokens.mutedOnBg,
          lineHeight: 1.25,
          textType: 'subtitle' as const,
          content: `<p><span style="font-size: ${fs(14)}px; color: ${tokens.mutedOnBg}; font-family: ${bodyFont};">${escapeHtml(subtitle)}</span></p>`,
        }]
      : []),
    {
      type: 'shape',
      id: `nvr-${nanoid(6)}`,
      left: sx(60),
      top: sy(subtitle ? 102 : 92),
      width: sx(64),
      height: sy(4),
      rotate: 0,
      viewBox: [sx(64), sy(4)],
      path: roundedRectPath(sx(64), sy(4), 2),
      fill: tokens.badgeFill,
      fixedRatio: false,
    },
  ]

  list.forEach((kpi, idx) => {
    const left = 60 + idx * (cardW + gap)
    const accent = idx % 2 === 0 ? tokens.accentOnCard : tokens.secondaryOnCard
    const barFill = idx % 2 === 0 ? tokens.badgeFill : tokens.secondaryBadgeFill
    const cw = sx(cardW)
    const ch = sy(346)
    const valSize = kpi.value.length > 7 ? 32 : kpi.value.length > 5 ? 38 : 48

    elements.push(
      {
        type: 'shape',
        id: `nvk-bg-${nanoid(6)}`,
        left: sx(left),
        top: sy(142),
        width: cw,
        height: ch,
        rotate: 0,
        viewBox: [cw, ch],
        path: roundedRectPath(cw, ch, 12),
        fill: tokens.surfaceColor,
        outline: { width: 1, style: 'solid', color: tokens.borderColor },
        fixedRatio: false,
      },
      {
        type: 'shape',
        id: `nvk-bar-${nanoid(6)}`,
        left: sx(left),
        top: sy(142),
        width: cw,
        height: sy(6),
        rotate: 0,
        viewBox: [200, 200],
        path: RECT_PATH,
        fill: barFill,
        fixedRatio: false,
      },
      {
        type: 'text',
        id: `nvk-val-${nanoid(6)}`,
        left: sx(left + 16),
        top: sy(176),
        width: sx(cardW - 32),
        height: sy(78),
        rotate: 0,
        defaultFontName: headingFont,
        defaultColor: accent,
        lineHeight: 1.1,
        content: `<p style="text-align: center;"><span style="font-size: ${fs(valSize)}px; color: ${accent}; font-family: ${headingFont};"><strong>${escapeHtml(kpi.value)}</strong></span></p>`,
      },
      {
        type: 'text',
        id: `nvk-lbl-${nanoid(6)}`,
        left: sx(left + 16),
        top: sy(274),
        width: sx(cardW - 32),
        height: sy(52),
        rotate: 0,
        defaultFontName: headingFont,
        defaultColor: tokens.textOnCard,
        lineHeight: 1.25,
        textType: 'itemTitle',
        content: `<p style="text-align: center;"><span style="font-size: ${fs(18)}px; color: ${tokens.textOnCard}; font-family: ${headingFont};"><strong>${escapeHtml(kpi.label)}</strong></span></p>`,
      },
      ...(kpi.detail
        ? [{
            type: 'text' as const,
            id: `nvk-det-${nanoid(6)}`,
            left: sx(left + 16),
            top: sy(336),
            width: sx(cardW - 32),
            height: sy(126),
            rotate: 0,
            defaultFontName: bodyFont,
            defaultColor: tokens.mutedOnCard,
            lineHeight: 1.45,
            textType: 'item' as const,
            content: `<p style="text-align: center;"><span style="font-size: ${fs(14)}px; color: ${tokens.mutedOnCard}; font-family: ${bodyFont};">${escapeHtml(kpi.detail)}</span></p>`,
          }]
        : []),
    )
  })

  return {
    id: `nv-${nanoid(8)}`,
    type: 'content',
    background: { type: 'solid', color: tokens.bgHex },
    elements,
  }
}

const pickContentArchetype = (
  spec: VectorOutlineSlide,
  items: SlideOutlineItem[],
  contentIndex: number,
  safeImageSrc?: string,
  preferNative = false,
): string => {
  if (spec.layout) {
    if (spec.layout === 'native') return 'native'
    if (isSwitchableLayout(spec.layout)) return spec.layout
  }
  if (spec.references?.length) return 'academic-references'
  if (safeImageSrc) return contentIndex % 2 === 0 ? 'visual-left' : 'visual-right'
  if (preferNative && items.length >= 1 && items.length <= 4 && contentIndex % 3 !== 2) return 'native'
  if (items.length >= 4) {
    const cycle = ['bento-grid', 'two-columns', 'process-steps', 'comparison-matrix']
    return cycle[contentIndex % cycle.length]
  }
  if (items.length === 3) {
    return contentIndex % 3 === 1 ? 'native' : 'three-cards'
  }
  if (items.length === 2) {
    return contentIndex % 2 === 0 ? 'two-columns' : 'assertion-evidence'
  }
  return contentIndex % 2 === 0 ? 'assertion-evidence' : 'native'
}

/**
 * Apply Brand Kit theme colors, font pairing, corner logo, and bottom footer across slides.
 * Idempotent: previous brand-kit logos/footers are replaced rather than duplicated.
 * Imported flat raster pages are preserved untouched.
 */
export const applyBrandKitToDeck = (
  slides: Slide[],
  theme: SlideTheme,
  brandKit: BrandKitConfig,
  options?: ApplyBrandKitOptions,
): { slides: Slide[]; theme: SlideTheme } => {
  const W = options?.viewportSize || 1000
  const ratio = options?.viewportRatio || 0.5625
  const H = W * ratio
  const kx = W / 1000
  const ky = H / 562.5

  const { theme: nextTheme, headingFont, bodyFont } = resolveMergedTheme(theme, brandKit)
  loadGoogleFonts([headingFont, bodyFont])

  let working: Slide[] = JSON.parse(JSON.stringify(slides))
  const flatSlideIds = new Set(working.filter(isImportedFlatSlide).map(sl => sl.id))

  if (options?.rethemeSlides) {
    const oldBg = validHex(theme.backgroundColor)
    const nextBg = validHex(nextTheme.backgroundColor)
    const oldPrimary = validHex(theme.themeColors?.[0])
    const nextPrimary = validHex(nextTheme.themeColors?.[0])
    const oldAccent = validHex(theme.themeColors?.[1])
    const nextAccent = validHex(nextTheme.themeColors?.[1])
    const oldIsDark = tinycolor(oldBg || '#ffffff').isDark()
    const nextIsDark = tinycolor(nextBg || '#ffffff').isDark()
    const polarityFlipped = oldIsDark !== nextIsDark
    const targetTokens = resolveLayoutTokens(nextTheme, { type: 'solid', color: nextBg || nextTheme.backgroundColor })

    working = working.map(slide => {
      if (flatSlideIds.has(slide.id)) return slide
      const next = { ...slide }
      if (nextBg && (!next.background || next.background.type === 'solid')) {
        const slideBg = validHex(next.background?.color)
        if (!slideBg || slideBg === oldBg || brandKit.backgroundColor || typeof brandKit.isDark === 'boolean') {
          next.background = { type: 'solid', color: nextBg }
        }
      }
      next.elements = (next.elements || []).map(el => {
        if (el.type === 'shape') {
          const fill = validHex(el.fill)
          if (fill && oldPrimary && nextPrimary && fill === oldPrimary) return { ...el, fill: nextPrimary }
          if (fill && oldAccent && nextAccent && fill === oldAccent) return { ...el, fill: nextAccent }
          if (fill && (polarityFlipped || (oldBg && fill === oldBg))) {
            const isCardSized = el.width >= 100 && el.height >= 60 && (!el.opacity || el.opacity >= 0.8)
            const lum = tinycolor(fill).getLuminance()
            const isOppositeLightCard = nextIsDark && lum >= 0.6
            const isOppositeDarkCard = !nextIsDark && lum <= 0.12 && rgbChroma(fill) <= 0.35
            if ((oldBg && fill === oldBg) || (isCardSized && (isOppositeLightCard || isOppositeDarkCard))) {
              return {
                ...el,
                fill: targetTokens.surfaceColor,
                ...(el.outline ? { outline: { ...el.outline, color: targetTokens.borderColor } } : {}),
              }
            }
          }
        }
        return el
      })
      return next
    })
  }

  // Apply font pairing + 14px minimum floor across non-flat slides only
  working = working.map(slide => (
    flatSlideIds.has(slide.id)
      ? slide
      : applyFontPairingToSlides([slide], headingFont, bodyFont, 14)[0]
  ))

  const logoUrl = sanitizeImageUrl(brandKit.logoUrl)
  const logoSizeKey: BrandKitLogoSize = brandKit.logoSize && LOGO_DIMENSIONS[brandKit.logoSize] ? brandKit.logoSize : 'md'
  const logoPos: BrandKitLogoPosition = brandKit.logoPosition || 'top-right'
  const footerText = String(brandKit.footerText || '').trim()

  const baseLogoDim = LOGO_DIMENSIONS[logoSizeKey]
  const logoW = Math.round(baseLogoDim.width * kx * 10) / 10
  const logoH = Math.round(baseLogoDim.height * ky * 10) / 10
  const marginX = Math.round(24 * kx * 10) / 10
  const marginY = Math.round(16 * ky * 10) / 10

  const logoLeft = logoPos === 'top-left' || logoPos === 'bottom-left' ? marginX : Math.round((W - logoW - marginX) * 10) / 10
  const logoTop = logoPos === 'top-left' || logoPos === 'top-right' ? marginY : Math.round((H - logoH - marginY) * 10) / 10

  working = working.map(slide => {
    if (flatSlideIds.has(slide.id)) return slide
    const cleaned = (slide.elements || []).filter(
      el => el.name !== BRAND_LOGO_NAME && el.name !== BRAND_FOOTER_NAME,
    )
    const bgHex = slideBackgroundHex(slide.background, nextTheme.backgroundColor)
    const tokens = resolveLayoutTokens(nextTheme, { type: 'solid', color: bgHex })

    if (logoUrl) {
      const logoEl: PPTImageElement = {
        type: 'image',
        id: `bk-logo-${nanoid(6)}`,
        name: BRAND_LOGO_NAME,
        left: logoLeft,
        top: logoTop,
        width: logoW,
        height: logoH,
        rotate: 0,
        fixedRatio: true,
        src: logoUrl,
        own: true,
      }
      cleaned.push(logoEl)
    }

    if (footerText) {
      const footerH = Math.round(24 * ky * 10) / 10
      const footerTop = Math.round((H - footerH - 6 * ky) * 10) / 10
      let footerLeft = Math.round(60 * kx * 10) / 10
      let footerW = Math.round((W - 120 * kx) * 10) / 10
      let footerAlign: 'left' | 'right' = 'left'

      if (logoUrl && logoPos === 'bottom-left') {
        footerLeft = Math.round((logoLeft + logoW + 18 * kx) * 10) / 10
        footerW = Math.max(120, Math.round((W - footerLeft - marginX) * 10) / 10)
        footerAlign = 'right'
      }
      else if (logoUrl && logoPos === 'bottom-right') {
        footerLeft = marginX
        footerW = Math.max(120, Math.round((logoLeft - marginX - 18 * kx) * 10) / 10)
        footerAlign = 'left'
      }

      const footerColor = ensureContrast(tokens.mutedOnBg, bgHex, 4.5, tokens.textOnBg)
      const fontStyle = bodyFont ? ` font-family: ${bodyFont};` : ''
      const footerEl: PPTTextElement = {
        type: 'text',
        id: `bk-footer-${nanoid(6)}`,
        name: BRAND_FOOTER_NAME,
        left: footerLeft,
        top: footerTop,
        width: footerW,
        height: footerH,
        rotate: 0,
        defaultFontName: bodyFont,
        defaultColor: footerColor,
        lineHeight: 1.2,
        textType: 'footer',
        content: `<p style="text-align: ${footerAlign};"><span style="font-size: 14px; color: ${footerColor};${fontStyle}">${escapeHtml(footerText)}</span></p>`,
      }
      cleaned.push(footerEl)
    }

    return { ...slide, elements: cleaned }
  })

  working = enforceDeckReadability(working, nextTheme, 14)
  return { slides: working, theme: nextTheme }
}

const defaultTemplateLoader = async (templateId: string): Promise<VectorTemplateJSON | null> => {
  if (typeof fetch !== 'function') return null
  try {
    const res = await fetch(`./mocks/gen/${templateId}.json`)
    if (!res.ok) return null
    const parsed = await res.json()
    return parsed && Array.isArray(parsed.slides) ? parsed as VectorTemplateJSON : null
  }
  catch {
    return null
  }
}

/**
 * Direct Native Vector Deck Builder: loads a gen_NNN native vector template JSON, populates the
 * user's structured outline into native editable PPTist Slide[] using both the template's native
 * vector motif slides and contrast-safe layout archetypes, and optionally hydrates a Brand Kit.
 */
export async function buildNativeVectorDeck(
  options: BuildNativeVectorDeckOptions,
): Promise<{ slides: Slide[]; theme: SlideTheme }> {
  const { outline, brandKit, viewportSize = 1000, viewportRatio = 0.5625 } = options
  const W = viewportSize
  const H = W * viewportRatio

  const normalizedId = normalizeTemplateId(options.templateId, brandKit?.isDark)
  let templateData: VectorTemplateJSON | null = null
  if (options.templateData && Array.isArray(options.templateData.slides)) {
    templateData = options.templateData
  }
  else if (options.loadTemplate) {
    try {
      const loaded = await options.loadTemplate(normalizedId)
      templateData = loaded && Array.isArray(loaded.slides) ? loaded : null
    }
    catch {
      templateData = null
    }
  }
  else {
    templateData = await defaultTemplateLoader(normalizedId)
  }

  const fromW = templateData?.width || 1000
  const fromH = templateData?.height || 562.5
  const templateSlides = templateData?.slides || []
  const templateFonts = extractTemplateFonts(templateData)
  const oldRoles = extractTemplateColorRoles(templateData)

  const { theme, headingFont, bodyFont } = resolveMergedTheme(templateData?.theme, brandKit, templateFonts)
  const tokens = resolveLayoutTokens(theme, { type: 'solid', color: theme.backgroundColor })
  const subtleAccent = buildSubtleMotifAccent(templateSlides, tokens, W, H)

  const builtSlides: Slide[] = []
  const explicitSlides = outline.slides || []
  const sections = outline.sections || []
  const firstExplicitCover = explicitSlides.find(sl => sl.type === 'cover')
  const hasExplicitEnd = explicitSlides.some(sl => sl.type === 'end')

  // 1. Cover slide (native vector motif) — always emitted before Agenda
  const coverKicker = String(brandKit?.name || '').trim()
  builtSlides.push(
    buildNativeCoverSlide(
      templateSlides,
      oldRoles,
      tokens,
      headingFont,
      bodyFont,
      firstExplicitCover?.title || outline.title || 'Untitled Presentation',
      firstExplicitCover?.subtitle || outline.subtitle || outline.presenter || '',
      W,
      H,
      fromW,
      fromH,
      coverKicker,
    ),
  )

  // 2. Agenda / Contents slide (native vector motif)
  const agendaTitles = sections.length
    ? sections.map(sec => sec.title).filter(Boolean)
    : explicitSlides.filter(sl => sl.type !== 'cover' && sl.type !== 'contents' && sl.type !== 'end').map(sl => sl.title).filter(Boolean)

  if (outline.includeContents !== false && agendaTitles.length >= 2) {
    const contentsSlide = buildNativeContentsSlide(
      templateSlides,
      oldRoles,
      tokens,
      headingFont,
      bodyFont,
      agendaTitles,
      W,
      H,
      fromW,
      fromH,
    )
    if (contentsSlide) builtSlides.push(contentsSlide)
  }

  const preferNative = normalizedId.startsWith('tpl_')
  let contentIdx = 0
  let transitionNum = 0

  const appendContentSlide = (spec: VectorOutlineSlide) => {
    const items = normalizeOutlineItems(spec)
    const imageSrc = sanitizeImageUrl(spec.imageSrc || spec.imageUrl)
    let slide: Slide

    if (spec.table && spec.table.headers?.length && spec.table.rows?.length) {
      slide = buildExplicitTableSlide(spec.title, spec.subtitle, spec.table, tokens, headingFont, bodyFont, W, H)
      if (subtleAccent.length) {
        slide.elements = [...subtleAccent.map(s => ({ ...s, id: `nvm-${nanoid(6)}` })), ...slide.elements]
      }
    }
    else if (spec.kpis?.length) {
      slide = buildExplicitKpiSlide(spec.title, spec.subtitle, spec.kpis, tokens, headingFont, bodyFont, W, H)
      if (subtleAccent.length) {
        slide.elements = [...subtleAccent.map(s => ({ ...s, id: `nvm-${nanoid(6)}` })), ...slide.elements]
      }
    }
    else {
      const archetype = pickContentArchetype(spec, items, contentIdx, imageSrc, preferNative)
      if (archetype === 'native') {
        const nativeSlide = buildNativeMotifContentSlide(
          templateSlides,
          oldRoles,
          tokens,
          headingFont,
          bodyFont,
          spec.title,
          items,
          W,
          H,
          fromW,
          fromH,
          contentIdx,
        )
        if (nativeSlide) {
          slide = nativeSlide
        }
        else {
          const baseSlide: Slide = {
            id: `nv-${nanoid(8)}`,
            type: 'content',
            background: { type: 'solid', color: tokens.bgHex },
            elements: [],
          }
          const slideOutline: SlideOutline = {
            title: spec.title,
            ...(spec.subtitle ? { subtitle: spec.subtitle } : {}),
            items,
            ...(imageSrc ? { imageSrc } : {}),
            ...(spec.references?.length ? { references: spec.references } : {}),
          }
          const fallbackArchetype = items.length <= 1 ? 'assertion-evidence' : 'two-columns'
          slide = reflowSlideToLayout(baseSlide, fallbackArchetype, theme, W, viewportRatio, { outline: slideOutline })
          if (subtleAccent.length) {
            slide.elements = [...subtleAccent.map(s => ({ ...s, id: `nvm-${nanoid(6)}` })), ...slide.elements]
          }
        }
      }
      else {
        const baseSlide: Slide = {
          id: `nv-${nanoid(8)}`,
          type: 'content',
          background: { type: 'solid', color: tokens.bgHex },
          elements: [],
        }
        const slideOutline: SlideOutline = {
          title: spec.title,
          ...(spec.subtitle ? { subtitle: spec.subtitle } : {}),
          items,
          ...(imageSrc ? { imageSrc } : {}),
          ...(spec.references?.length ? { references: spec.references } : {}),
        }
        slide = reflowSlideToLayout(baseSlide, archetype, theme, W, viewportRatio, { outline: slideOutline })
        if (subtleAccent.length) {
          slide.elements = [...subtleAccent.map(s => ({ ...s, id: `nvm-${nanoid(6)}` })), ...slide.elements]
        }
      }
    }

    if (spec.notes) slide.remark = spec.notes
    builtSlides.push(slide)
    contentIdx += 1
  }

  // 3. Section-based or flat slide-based body
  for (const section of sections) {
    if (section.slides?.length) {
      transitionNum += 1
      builtSlides.push(
        buildNativeTransitionSlide(
          templateSlides,
          oldRoles,
          tokens,
          headingFont,
          bodyFont,
          transitionNum,
          section.title,
          section.subtitle || '',
          W,
          H,
          fromW,
          fromH,
        ),
      )
      for (const child of section.slides) {
        appendContentSlide(child)
      }
    }
    else {
      appendContentSlide({
        title: section.title,
        subtitle: section.subtitle,
        layout: section.layout,
        bullets: section.bullets,
        items: section.items,
        kpis: section.kpis,
        table: section.table,
        imageUrl: section.imageUrl,
        imageSrc: section.imageSrc,
        references: section.references,
        notes: section.notes,
      })
    }
  }

  for (const slideSpec of explicitSlides) {
    if (slideSpec === firstExplicitCover) continue
    if (slideSpec.type === 'cover') {
      builtSlides.push(
        buildNativeCoverSlide(
          templateSlides,
          oldRoles,
          tokens,
          headingFont,
          bodyFont,
          slideSpec.title || outline.title,
          slideSpec.subtitle || outline.subtitle || '',
          W,
          H,
          fromW,
          fromH,
        ),
      )
    }
    else if (slideSpec.type === 'transition') {
      transitionNum += 1
      builtSlides.push(
        buildNativeTransitionSlide(
          templateSlides,
          oldRoles,
          tokens,
          headingFont,
          bodyFont,
          transitionNum,
          slideSpec.title,
          slideSpec.subtitle || '',
          W,
          H,
          fromW,
          fromH,
        ),
      )
    }
    else if (slideSpec.type === 'end') {
      builtSlides.push(
        buildNativeEndSlide(
          templateSlides,
          oldRoles,
          tokens,
          headingFont,
          bodyFont,
          slideSpec.title || outline.closingTitle || 'Thank you',
          slideSpec.subtitle || outline.closingSubtitle || '',
          W,
          H,
          fromW,
          fromH,
        ),
      )
    }
    else if (slideSpec.type !== 'contents') {
      appendContentSlide(slideSpec)
    }
  }

  // 4. Closing slide (native vector motif)
  if (outline.includeClosing !== false && !hasExplicitEnd) {
    builtSlides.push(
      buildNativeEndSlide(
        templateSlides,
        oldRoles,
        tokens,
        headingFont,
        bodyFont,
        outline.closingTitle || 'Thank you',
        outline.closingSubtitle || outline.presenter || '',
        W,
        H,
        fromW,
        fromH,
      ),
    )
  }

  // 5. Apply Brand Kit (logo, footer, fonts) + enforce WCAG AA contrast & 14px floor
  let finalSlides = builtSlides
  let finalTheme = theme

  if (brandKit) {
    const branded = applyBrandKitToDeck(finalSlides, finalTheme, brandKit, {
      viewportSize: W,
      viewportRatio,
      rethemeSlides: false,
    })
    finalSlides = branded.slides
    finalTheme = branded.theme
  }
  else {
    finalSlides = applyFontPairingToSlides(finalSlides, headingFont, bodyFont, 14)
    finalSlides = enforceDeckReadability(finalSlides, finalTheme, 14)
    loadGoogleFonts(collectDeckFonts(finalSlides, finalTheme.fontName))
  }

  return { slides: finalSlides, theme: finalTheme }
}

/** Extract plain text lines from a deck for verification or summaries without regex. */
export const collectDeckTextStats = (slides: Slide[]): { minFontPx: number; slideCount: number; textCount: number } => {
  let minFontPx = Infinity
  let textCount = 0
  for (const slide of slides) {
    for (const el of slide.elements) {
      if (el.type === 'text') {
        const plain = stripHtmlTags(el.content || '').trim()
        if (!plain) continue
        textCount += 1
        for (const px of fontSizesPx(el.content || '')) {
          if (px > 0 && px < minFontPx) minFontPx = px
        }
      }
      else if (el.type === 'shape' && el.text?.content) {
        const plain = stripHtmlTags(el.text.content).trim()
        if (!plain) continue
        textCount += 1
        for (const px of fontSizesPx(el.text.content)) {
          if (px > 0 && px < minFontPx) minFontPx = px
        }
      }
    }
  }
  return {
    minFontPx: minFontPx === Infinity ? 14 : minFontPx,
    slideCount: slides.length,
    textCount,
  }
}
