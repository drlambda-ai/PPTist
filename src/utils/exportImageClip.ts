import type { ImageClipDataRange } from '@/types/slides'

export interface ImageClipExportGeometry {
  w: number
  h: number
  sizing?: {
    type: 'crop'
    x: number
    y: number
    w: number
    h: number
  }
}

const EMU_PER_INCH = 914400
const PPTXGEN_INCHES_LIMIT = 100
const FULL_CROP_EPSILON = 1e-4

const clampPercent = (raw: unknown, fallback: number): number => {
  if (raw === null || raw === undefined || raw === '') return fallback
  const value = Number(raw)
  if (!Number.isFinite(value)) return fallback
  if (value < 0) return 0
  if (value > 100) return 100
  return value
}

/**
 * pptxgenjs treats numeric dimensions >= 100 as EMU instead of inches
 * (see getSmartParseNumber). Convert large inch values explicitly to EMU.
 */
const toPptxGenDimension = (inches: number): number => {
  return inches >= PPTXGEN_INCHES_LIMIT ? Math.round(inches * EMU_PER_INCH) : inches
}

/**
 * Compute pptxgenjs image dimensions and optional crop sizing from PPTist's
 * percentage-based clip range (`0..100`) and canvas `ratioPx2Inch`.
 */
export const computeImageClipExportGeometry = (
  widthPx: number,
  heightPx: number,
  range: ImageClipDataRange | undefined,
  ratioPx2Inch: number,
): ImageClipExportGeometry => {
  const safeRatio = Number.isFinite(ratioPx2Inch) && ratioPx2Inch > 0 ? ratioPx2Inch : 96
  const boxW = widthPx / safeRatio
  const boxH = heightPx / safeRatio
  const safeBoxW = toPptxGenDimension(boxW)
  const safeBoxH = toPptxGenDimension(boxH)

  if (!Array.isArray(range) || range.length < 2 || !Array.isArray(range[0]) || !Array.isArray(range[1])) {
    return { w: safeBoxW, h: safeBoxH }
  }

  const startX = clampPercent(range[0][0], 0)
  const startY = clampPercent(range[0][1], 0)
  const endX = clampPercent(range[1][0], 100)
  const endY = clampPercent(range[1][1], 100)

  const spanX = (endX - startX) / 100
  const spanY = (endY - startY) / 100

  if (spanX <= 0 || spanY <= 0) {
    return { w: safeBoxW, h: safeBoxH }
  }

  const isUncropped = (
    startX <= FULL_CROP_EPSILON
    && startY <= FULL_CROP_EPSILON
    && (100 - endX) <= FULL_CROP_EPSILON
    && (100 - endY) <= FULL_CROP_EPSILON
  )
  if (isUncropped) {
    return { w: safeBoxW, h: safeBoxH }
  }

  const fullW = boxW / spanX
  const fullH = boxH / spanY
  const cropX = (startX / 100) * fullW
  const cropY = (startY / 100) * fullH

  return {
    w: toPptxGenDimension(fullW),
    h: toPptxGenDimension(fullH),
    sizing: {
      type: 'crop',
      x: toPptxGenDimension(cropX),
      y: toPptxGenDimension(cropY),
      w: toPptxGenDimension(boxW),
      h: toPptxGenDimension(boxH),
    },
  }
}
