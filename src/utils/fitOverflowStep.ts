import { computeOverflowShrinkFactor } from './exportTextSpacing'

export interface FitOverflowDecisionInput {
  need: number
  room: number
  height: number
  round: number
  hasSpacedFrom: boolean
}

export interface FitOverflowShrinkResult {
  action: 'skip' | 'update'
  height: number
  content?: string
  releaseFloor?: boolean
}

export function shouldSkipFitOverflowBeforeShrink({
  need,
  room,
  height,
  round,
  hasSpacedFrom,
}: FitOverflowDecisionInput): boolean {
  if (room <= 8) return true
  if (need > room + 2) return false
  return room <= height + 2 && round > 0 && !hasSpacedFrom
}

const FIT_OVERFLOW_MIN_SCALE = 0.6

export function computeFitOverflowScale(room: number, need: number): number {
  return computeOverflowShrinkFactor(room, need)
}

export function buildFitOverflowFloors(
  originalSizes: readonly number[],
  explicitFloor: readonly (number | undefined)[] = [],
  hasSpacedFrom = false,
): readonly number[] {
  if (hasSpacedFrom) return explicitFloor.map(v => v ?? 0)
  // set_font_size passes the pre-edit sizes. The current HTML already contains the requested enlargement.
  return originalSizes.map((px, i) => explicitFloor[i] ?? Math.ceil(px * 10 * FIT_OVERFLOW_MIN_SCALE) / 10)
}

export function shrinkFitOverflowFontSize(px: number, scale: number, floorPx = 0): number {
  return Math.max(9, floorPx, Math.round(px * scale * 10) / 10)
}

export function resolveFitOverflowUpdate({
  need,
  room,
  height,
  round,
  hasSpacedFrom,
  html,
  released,
  shrink,
}: FitOverflowDecisionInput & {
  html: string
  released: boolean
  shrink: (useFloor: boolean) => string
}): FitOverflowShrinkResult {
  if (shouldSkipFitOverflowBeforeShrink({ need, room, height, round, hasSpacedFrom })) {
    return { action: 'skip', height }
  }

  const nextHeight = Math.max(height, Math.min(need, room))
  if (need <= room + 2) {
    if (nextHeight <= height + 0.5) return { action: 'skip', height }
    return { action: 'update', height: nextHeight }
  }

  let content = shrink(!released)
  let releaseFloor = false
  if (hasSpacedFrom && content === html && !released) {
    releaseFloor = true
    content = shrink(false)
  }
  if (content === html && nextHeight <= height + 0.5) {
    return { action: 'skip', height }
  }
  return {
    action: 'update',
    height: nextHeight,
    content: content !== html ? content : undefined,
    releaseFloor,
  }
}
