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
