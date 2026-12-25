export const DEFAULT_VIEWPORT_SIZE = 1000
export const DEFAULT_VIEWPORT_RATIO = 0.5625

const LEGACY_CLASSIC_VIEWPORT_WIDTH = 960
const LEGACY_WIDESCREEN_VIEWPORT_WIDTH = 1280
const FULL_BLEED_TOLERANCE_PX = 6
const EDGE_FLUSH_TOLERANCE_PX = 4
const EXTENT_TOLERANCE_PX = 6
const WIDESCREEN_BLEED_MARGIN_PX = 40

export interface SavedSlideElementLike {
  type?: string
  left?: number
  top?: number
  width?: number
  height?: number
}

export interface SavedSlideLike {
  elements?: SavedSlideElementLike[]
}

export interface SavedDeckViewportInput {
  viewportSize?: number
  viewportRatio?: number
  session?: { mode?: string } | null
  slides?: SavedSlideLike[] | null
}

export interface PptxExportMetrics {
  ratioPx2Inch: number
  ratioPx2Pt: number
  slideWidthInches: number
  slideHeightInches: number
}

export const resolveSavedViewportRatio = (
  saved: SavedDeckViewportInput | null | undefined,
  defaultViewportRatio = DEFAULT_VIEWPORT_RATIO,
): number => {
  const ratio = saved?.viewportRatio
  if (typeof ratio === 'number' && Number.isFinite(ratio) && ratio > 0) {
    return ratio
  }
  return defaultViewportRatio
}

const isPositiveFinite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const isFullBleedElement = (
  el: SavedSlideElementLike,
  targetWidth: number,
  targetHeight: number,
): boolean => {
  if (el.type === 'line') return false
  if (!isFiniteNumber(el.left) || !isFiniteNumber(el.top) || !isPositiveFinite(el.width) || !isPositiveFinite(el.height)) {
    return false
  }
  return (
    Math.abs(el.left) <= FULL_BLEED_TOLERANCE_PX &&
    Math.abs(el.top) <= FULL_BLEED_TOLERANCE_PX &&
    Math.abs(el.width - targetWidth) <= FULL_BLEED_TOLERANCE_PX &&
    Math.abs(el.height - targetHeight) <= FULL_BLEED_TOLERANCE_PX
  )
}

/**
 * Resolve the canvas viewportSize for a saved deck.
 * - New saves store `viewportSize` explicitly and return it as-is.
 * - Legacy saves (saved before `viewportSize` was persisted) recover 960px for classic PPTX
 *   imports or 1280px for widescreen PPTX imports instead of falling back to 1000px.
 */
export const resolveSavedViewportSize = (
  saved: SavedDeckViewportInput | null | undefined,
  defaultViewportSize = DEFAULT_VIEWPORT_SIZE,
): number => {
  if (isPositiveFinite(saved?.viewportSize)) {
    return saved.viewportSize
  }

  if (saved?.session?.mode === 'native') {
    return defaultViewportSize
  }

  const slides = Array.isArray(saved?.slides) ? saved.slides : []
  if (!slides.length) {
    return defaultViewportSize
  }

  const ratio = resolveSavedViewportRatio(saved)
  const candidates = [defaultViewportSize, LEGACY_CLASSIC_VIEWPORT_WIDTH, LEGACY_WIDESCREEN_VIEWPORT_WIDTH]
  const fullBleedCounts = new Map<number, number>(candidates.map(w => [w, 0]))

  let maxRight = 0
  let maxBottom = 0
  let hasClassicEdgeSpan = false
  const classicHeight = LEGACY_CLASSIC_VIEWPORT_WIDTH * ratio
  const defaultHeight = defaultViewportSize * ratio
  const widescreenHeight = LEGACY_WIDESCREEN_VIEWPORT_WIDTH * ratio

  for (const slide of slides) {
    const elements = Array.isArray(slide?.elements) ? slide.elements : []
    const matchedOnSlide = new Set<number>()

    for (const el of elements) {
      if (el?.type === 'line') continue
      if (!isFiniteNumber(el?.left) || !isFiniteNumber(el?.top) || !isPositiveFinite(el?.width) || !isPositiveFinite(el?.height)) {
        continue
      }

      const right = el.left + el.width
      const bottom = el.top + el.height
      if (right > maxRight) maxRight = right
      if (bottom > maxBottom) maxBottom = bottom

      for (const candidateW of candidates) {
        if (!matchedOnSlide.has(candidateW) && isFullBleedElement(el, candidateW, candidateW * ratio)) {
          matchedOnSlide.add(candidateW)
          fullBleedCounts.set(candidateW, (fullBleedCounts.get(candidateW) || 0) + 1)
        }
      }

      // Require true edge-to-edge span on one axis (full-width 960 band from left≈0, or
      // full-height 540 panel from top≈0 flush to left≈0 or right≈960) so a 1000px slide
      // with standard 40px margins (left: 40, width: 920 -> right: 960) never matches.
      const isFullWidth960Band =
        Math.abs(el.left) <= EDGE_FLUSH_TOLERANCE_PX &&
        Math.abs(el.width - LEGACY_CLASSIC_VIEWPORT_WIDTH) <= EDGE_FLUSH_TOLERANCE_PX
      const isFullHeight960Panel =
        Math.abs(el.top) <= EDGE_FLUSH_TOLERANCE_PX &&
        Math.abs(el.height - classicHeight) <= EDGE_FLUSH_TOLERANCE_PX &&
        (Math.abs(el.left) <= EDGE_FLUSH_TOLERANCE_PX || Math.abs(right - LEGACY_CLASSIC_VIEWPORT_WIDTH) <= EDGE_FLUSH_TOLERANCE_PX)
      if (isFullWidth960Band || isFullHeight960Panel) {
        hasClassicEdgeSpan = true
      }
    }
  }

  let bestCandidate: number | null = null
  let bestCount = 0
  for (const candidateW of candidates) {
    const count = fullBleedCounts.get(candidateW) || 0
    if (count > bestCount) {
      bestCount = count
      bestCandidate = candidateW
    }
  }
  if (bestCandidate !== null && maxRight <= bestCandidate + 80 && maxBottom <= bestCandidate * ratio + 80) {
    return bestCandidate
  }

  // Widescreen 1280x720 decks extend clearly past 1000x562.5 (whether or not session metadata is present).
  if (
    (maxRight > defaultViewportSize + EXTENT_TOLERANCE_PX && maxRight <= LEGACY_WIDESCREEN_VIEWPORT_WIDTH + WIDESCREEN_BLEED_MARGIN_PX) ||
    (maxBottom > defaultHeight + EXTENT_TOLERANCE_PX && maxBottom <= widescreenHeight + WIDESCREEN_BLEED_MARGIN_PX)
  ) {
    return LEGACY_WIDESCREEN_VIEWPORT_WIDTH
  }

  const fitsClassicCanvas =
    maxRight > 0 &&
    maxRight <= LEGACY_CLASSIC_VIEWPORT_WIDTH + EXTENT_TOLERANCE_PX &&
    maxBottom <= classicHeight + EXTENT_TOLERANCE_PX

  const hasNonNativeSession = Boolean(saved?.session && saved.session.mode !== 'native')
  if (fitsClassicCanvas && (hasNonNativeSession || hasClassicEdgeSpan)) {
    return LEGACY_CLASSIC_VIEWPORT_WIDTH
  }

  return defaultViewportSize
}

export const computePptxExportMetrics = (
  viewportSize: number,
  viewportRatio: number,
): PptxExportMetrics => {
  const safeWidth = isPositiveFinite(viewportSize) ? viewportSize : DEFAULT_VIEWPORT_SIZE
  const safeRatio = isPositiveFinite(viewportRatio) ? viewportRatio : DEFAULT_VIEWPORT_RATIO
  const ratioPx2Inch = 96 * (safeWidth / 960)
  const ratioPx2Pt = (96 / 72) * (safeWidth / 960)
  return {
    ratioPx2Inch,
    ratioPx2Pt,
    slideWidthInches: safeWidth / ratioPx2Inch,
    slideHeightInches: (safeWidth * safeRatio) / ratioPx2Inch,
  }
}
