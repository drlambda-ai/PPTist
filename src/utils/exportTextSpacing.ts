export interface TextSpacingSlice {
  text?: string
  options?: Record<string, any>
}

export const applyParagraphSpacing = <T extends TextSpacingSlice>(
  slices: T[],
  paraSpaceBeforePt: number,
): T[] => {
  if (!slices.length) return slices
  const hasSpacing = Number.isFinite(paraSpaceBeforePt) && paraSpaceBeforePt > 0

  // Split embedded newlines into explicit breakLine slices so pptxgenjs never
  // reuses a single options object across split paragraphs.
  const expanded: T[] = []
  for (const slice of slices) {
    if (typeof slice.text === 'string' && slice.text.includes('\n')) {
      const lines = slice.text.split('\n')
      lines.forEach((line, idx) => {
        const isLast = idx === lines.length - 1
        const nextOpts = { ...(slice.options || {}) }
        if (!isLast) nextOpts.breakLine = true
        expanded.push({ ...slice, text: line, options: nextOpts })
      })
    }
    else {
      expanded.push({ ...slice, options: slice.options ? { ...slice.options } : {} })
    }
  }

  let paragraphIndex = 0
  let atParagraphStart = true

  for (const slice of expanded) {
    const opts = slice.options || (slice.options = {})
    if (hasSpacing && paragraphIndex > 0 && atParagraphStart) {
      if (opts.paraSpaceBefore === undefined) {
        opts.paraSpaceBefore = paraSpaceBeforePt
      }
      atParagraphStart = false
    }
    else if (slice.text) {
      atParagraphStart = false
    }

    if (opts.breakLine) {
      paragraphIndex += 1
      atParagraphStart = true
    }
  }

  return expanded
}

export const computeOverflowClearance = (initialGapPx: number): number => {
  if (!Number.isFinite(initialGapPx) || initialGapPx < 0) return 6
  return Math.max(4, Math.min(12, initialGapPx))
}

export const computeOverflowShrinkFactor = (roomPx: number, needPx: number): number => {
  if (!Number.isFinite(roomPx) || !Number.isFinite(needPx) || roomPx <= 0 || needPx <= roomPx) return 1
  return Math.max(0.6, Math.min(0.95, Math.sqrt(roomPx / needPx)))
}

export interface ExportTextBoxLike {
  id?: string
  left: number
  top: number
  width: number
  height: number
  fill?: string
  gradient?: unknown
  pattern?: string
  special?: boolean
  outline?: { width?: number }
  rotate?: number
  vertical?: boolean
}

export interface ExportSlideElementBounds {
  id?: string
  left?: number
  top?: number
  width?: number
  height?: number
}

// Browser webfont metrics can be ~1-2% narrower than LibreOffice/PowerPoint
// embedded TTF advances, pushing the last word of a title onto an extra line.
// Give borderless, left-aligned horizontal text a small clear-space width cushion
// on the right so line counts match the editor without shifting left alignment
// or colliding with sibling elements.
export const computeBorderlessTextExportWidth = (
  el: ExportTextBoxLike,
  slideElements: ReadonlyArray<ExportSlideElementBounds>,
  viewportWidth: number,
  slices: ReadonlyArray<TextSpacingSlice>,
): number => {
  if (
    !Number.isFinite(el.width) || el.width <= 0 ||
    !Number.isFinite(el.left) || !Number.isFinite(el.top) || !Number.isFinite(el.height) ||
    !Number.isFinite(viewportWidth) || viewportWidth <= 0
  ) {
    return el.width
  }
  if (
    el.fill ||
    el.gradient ||
    el.pattern ||
    el.special ||
    (el.outline?.width ?? 0) > 0 ||
    el.rotate ||
    el.vertical
  ) {
    return el.width
  }

  const hasNonLeftAlign = slices.some(slice => {
    const align = slice.options?.align
    return align !== undefined && align !== 'left'
  })
  if (hasNonLeftAlign) return el.width

  if (el.width < 120) return el.width
  const desiredSlack = Math.min(24, Math.round(el.width * 0.03))
  const elRight = el.left + el.width
  const elBottom = el.top + el.height
  let rightLimit = viewportWidth - 16

  for (const other of slideElements) {
    if (other === el || (el.id && other.id && el.id === other.id)) continue
    if (
      typeof other.left !== 'number' || typeof other.top !== 'number' ||
      typeof other.width !== 'number' || typeof other.height !== 'number'
    ) continue
    const otherRight = other.left + other.width
    const verticalOverlap = other.top < elBottom && (other.top + other.height) > el.top
    if (!verticalOverlap) continue

    // Stay inside any enclosing card/container shape (at least 8px inner right margin)
    if (other.left <= el.left + 2 && otherRight >= elRight - 2) {
      rightLimit = Math.min(rightLimit, otherRight - 8)
    }
    // Never expand into or across a sibling sitting to the right (including slight padding overlaps)
    else if (other.left > el.left + 2 && otherRight > elRight) {
      rightLimit = Math.min(rightLimit, other.left - 8)
    }
  }

  const available = Math.max(0, rightLimit - elRight)
  return el.width + Math.min(desiredSlack, available)
}
