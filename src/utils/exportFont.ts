import type { Slide } from '@/types/slides'

export const DEFAULT_CN_FONT_FACE = '微软雅黑'
export const DEFAULT_JP_FONT_FACE = 'Yu Gothic'

export const hasJapaneseKana = (text: string): boolean => {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (
      (code >= 0x3041 && code <= 0x3096)
      || (code >= 0x309d && code <= 0x309f)
      || (code >= 0x30a1 && code <= 0x30fa)
      || (code >= 0x30fd && code <= 0x30ff)
      || (code >= 0x31f0 && code <= 0x31ff)
      || (code >= 0xff66 && code <= 0xff9f)
    ) {
      return true
    }
  }
  return false
}

export const slidesHaveJapaneseKana = (targetSlides: Slide[]): boolean => {
  if (!Array.isArray(targetSlides)) return false
  for (const slide of targetSlides) {
    if (!slide) continue
    if (slide.remark && hasJapaneseKana(slide.remark)) return true
    if (!Array.isArray(slide.elements)) continue
    for (const el of slide.elements) {
      if (!el) continue
      if (el.type === 'text' && el.content && hasJapaneseKana(el.content)) return true
      if (el.type === 'shape' && el.text?.content && hasJapaneseKana(el.text.content)) return true
      if (el.type === 'table' && Array.isArray(el.data)) {
        for (const row of el.data) {
          if (!Array.isArray(row)) continue
          for (const cell of row) {
            if (cell?.text && hasJapaneseKana(cell.text)) return true
          }
        }
      }
      if (el.type === 'chart') {
        if (Array.isArray(el.data?.labels) && el.data.labels.some(label => hasJapaneseKana(String(label)))) return true
        if (Array.isArray(el.data?.legends) && el.data.legends.some(legend => hasJapaneseKana(String(legend)))) return true
      }
    }
  }
  return false
}

export const resolveExportDefaultFontFace = (targetSlides: Slide[]): string => {
  return slidesHaveJapaneseKana(targetSlides) ? DEFAULT_JP_FONT_FACE : DEFAULT_CN_FONT_FACE
}

const GENERIC_CSS_FONTS = new Set([
  'sans-serif',
  'serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'ui-rounded',
  '-apple-system',
  'blinkmacsystemfont',
  'inherit',
  'initial',
  'unset',
])

const decodeQuoteEntities = (value: string): string => {
  return value
    .split('&quot;').join('"')
    .split('&#34;').join('"')
    .split('&apos;').join('\'')
    .split('&#39;').join('\'')
}

export const normalizeExportFontFace = (fontFamily?: string | null): string => {
  if (!fontFamily) return ''
  const parts = decodeQuoteEntities(fontFamily).split(',')
  for (const part of parts) {
    let cleaned = part.trim()
    while (
      cleaned.length >= 2
      && (
        (cleaned.startsWith('"') && cleaned.endsWith('"'))
        || (cleaned.startsWith('\'') && cleaned.endsWith('\''))
      )
    ) {
      cleaned = cleaned.slice(1, -1).trim()
    }
    if (cleaned && !GENERIC_CSS_FONTS.has(cleaned.toLowerCase())) return cleaned
  }
  return ''
}

export const isBoldFontWeight = (fontWeight?: string | number | null): boolean => {
  if (fontWeight === undefined || fontWeight === null) return false
  if (typeof fontWeight === 'number') return fontWeight >= 600
  const normalized = fontWeight.trim().toLowerCase()
  if (normalized === 'bold' || normalized === 'bolder') return true
  const numeric = Number(normalized)
  return Number.isFinite(numeric) && numeric >= 600
}
