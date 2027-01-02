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

export interface BalancedTitleElementLike {
  textType?: string
  vAlign?: string
  vertical?: boolean
  content?: string
}

const maxHtmlFontSizePx = (html: string): number => {
  let maxPx = 0
  let pos = 0
  while (pos < html.length) {
    const idx = html.indexOf('font-size:', pos)
    if (idx === -1) break
    let start = idx + 'font-size:'.length
    while (start < html.length && html[start] === ' ') start += 1
    let end = start
    while (end < html.length && ((html[end] >= '0' && html[end] <= '9') || html[end] === '.')) end += 1
    const val = Number.parseFloat(html.slice(start, end))
    if (Number.isFinite(val)) {
      const unit = html.slice(end, end + 2).toLowerCase()
      const px = unit === 'pt' ? val * (4 / 3) : val
      if (px > maxPx) maxPx = px
    }
    pos = Math.max(end, idx + 1)
  }
  return maxPx
}

export const isBalancedTitleElement = (el: BalancedTitleElementLike): boolean => {
  if (el.vertical || !el.content) return false
  const html = el.content
  const paragraphCount = html.split('<p').length - 1
  if (paragraphCount > 1) return false
  const isCentered = html.includes('text-align: center') || html.includes('text-align:center')
  if (!isCentered) return false
  if (el.textType === 'title') return true
  if (el.textType) return false
  return el.vAlign === 'middle' && maxHtmlFontSizePx(html) >= 28
}

// Calibrated against Inter-Bold at 100px so greedy line wrapping matches
// PowerPoint/LibreOffice closely in both browser and headless unit tests.
const estimateCharWidthRatio = (ch: string): number => {
  if (ch === ' ' || ch === '\u00A0') return 0.27
  if ('ilIjtfr1|.,:;!\'`'.includes(ch)) return 0.34
  if ('mwMW@'.includes(ch)) return 0.86
  if (ch >= 'A' && ch <= 'Z') return 0.69
  if (ch >= '0' && ch <= '9') return 0.58
  return 0.56
}

const estimateCharWidthPx = (ch: string, fontSizePx: number, bold: boolean): number => {
  return estimateCharWidthRatio(ch) * fontSizePx * (bold ? 1.04 : 1.0)
}

interface MeasuredWord {
  text: string
  widthPx: number
  spaceBeforePx: number
}

// Keep the last word of a wrapped centered cover/title box from sitting alone
// on its own line in PPTX export. Uses U+00A0 (non-breaking space) instead of
// a hard newline so PowerPoint/LibreOffice still reflow naturally if resized.
export const preventExportTitleOrphan = <T extends TextSpacingSlice>(
  slices: T[],
  innerWidthPx: number,
  fallbackFontSizePx: number,
  ratioPx2Pt = 4 / 3,
): T[] => {
  if (!slices.length || !Number.isFinite(innerWidthPx) || innerWidthPx <= 0) return slices
  if (slices.some(s => s.options?.breakLine || (typeof s.text === 'string' && s.text.includes('\n')))) {
    return slices
  }

  // Measure each word using each character's own slice font size and weight.
  const words: MeasuredWord[] = []
  let currentText = ''
  let currentWidth = 0
  let pendingSpacePx = 0

  for (const slice of slices) {
    if (typeof slice.text !== 'string' || !slice.text.length) continue
    const sliceFontPt = typeof slice.options?.fontSize === 'number'
      ? slice.options.fontSize
      : undefined
    const fontSizePx = sliceFontPt ? sliceFontPt * ratioPx2Pt : fallbackFontSizePx
    if (!Number.isFinite(fontSizePx) || fontSizePx <= 0) return slices
    const bold = Boolean(slice.options?.bold)

    for (let i = 0; i < slice.text.length; i += 1) {
      const ch = slice.text[i]
      if (ch === ' ') {
        if (currentText.length > 0) {
          words.push({ text: currentText, widthPx: currentWidth, spaceBeforePx: pendingSpacePx })
          currentText = ''
          currentWidth = 0
          pendingSpacePx = 0
        }
        pendingSpacePx += estimateCharWidthPx(' ', fontSizePx, bold)
      }
      else {
        currentText += ch
        currentWidth += estimateCharWidthPx(ch, fontSizePx, bold)
      }
    }
  }
  if (currentText.length > 0) {
    words.push({ text: currentText, widthPx: currentWidth, spaceBeforePx: pendingSpacePx })
  }
  if (words.length < 4) return slices

  const greedyLines = (tokens: MeasuredWord[]): MeasuredWord[][] => {
    const lines: MeasuredWord[][] = []
    let current: MeasuredWord[] = []
    let used = 0
    for (const tok of tokens) {
      const sep = current.length ? tok.spaceBeforePx : 0
      if (current.length && used + sep + tok.widthPx > innerWidthPx) {
        lines.push(current)
        current = [tok]
        used = tok.widthPx
      }
      else {
        used = current.length ? used + sep + tok.widthPx : tok.widthPx
        current.push(tok)
      }
    }
    if (current.length) lines.push(current)
    return lines
  }

  const baseLines = greedyLines(words)
  if (baseLines.length < 2 || baseLines[baseLines.length - 1].length !== 1) return slices

  const joinTail = (count: number): MeasuredWord[] => {
    const tail = words.slice(-count)
    const combinedText = tail.map(w => w.text).join('\u00A0')
    let combinedWidth = tail[0].widthPx
    for (let i = 1; i < tail.length; i += 1) {
      combinedWidth += tail[i].spaceBeforePx + tail[i].widthPx
    }
    return [
      ...words.slice(0, -count),
      { text: combinedText, widthPx: combinedWidth, spaceBeforePx: tail[0].spaceBeforePx },
    ]
  }

  const candidates: Array<{ tokens: MeasuredWord[]; bindSpaces: number }> = []
  if (words.length >= 5 && words[words.length - 3].text.length <= 3 && !words[words.length - 3].text.includes('\u00A0')) {
    candidates.push({ tokens: joinTail(3), bindSpaces: 2 })
  }
  candidates.push({ tokens: joinTail(2), bindSpaces: 1 })

  let chosenBindSpaces = 0
  for (const cand of candidates) {
    const lines = greedyLines(cand.tokens)
    const lastTokenW = cand.tokens[cand.tokens.length - 1].widthPx
    if (lines.length === baseLines.length && lastTokenW <= innerWidthPx * 0.9) {
      chosenBindSpaces = cand.bindSpaces
      break
    }
  }
  if (!chosenBindSpaces) return slices

  // Replace the last `chosenBindSpaces` word-separating ASCII space runs across slices with U+00A0.
  const cloned = slices.map(s => ({ ...s, options: s.options ? { ...s.options } : undefined }))
  let remaining = chosenBindSpaces
  let inBoundGap = false
  let seenWordChar = false
  for (let i = cloned.length - 1; i >= 0; i -= 1) {
    const text = cloned[i].text
    if (typeof text !== 'string' || !text.length) continue
    const chars = Array.from(text)
    let done = false
    for (let j = chars.length - 1; j >= 0; j -= 1) {
      const ch = chars[j]
      if (ch === ' ') {
        if (inBoundGap) {
          chars[j] = '\u00A0'
        }
        else if (seenWordChar && remaining > 0) {
          chars[j] = '\u00A0'
          remaining -= 1
          inBoundGap = true
        }
      }
      else {
        seenWordChar = true
        if (inBoundGap) {
          inBoundGap = false
          if (remaining === 0) {
            done = true
            break
          }
        }
      }
    }
    cloned[i].text = chars.join('')
    if (done) break
  }
  return cloned
}
