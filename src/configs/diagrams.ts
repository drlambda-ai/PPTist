import { nanoid } from 'nanoid'
import tinycolor from 'tinycolor2'
import type {
  LineBinding,
  PPTElement,
  PPTLineElement,
  PPTShapeElement,
  PPTTextElement,
  Slide,
  SlideBackground,
  SlideTheme,
} from '@/types/slides'
import {
  CIRCLE_PATH,
  ensureContrast,
  escapeHtml,
  readableOnFill,
  RECT_PATH,
  resolveLayoutTokens,
  roundedRectPath,
  trapezoidPath,
  type LayoutTokens,
} from '@/configs/layouts'
import { buildIconShape } from '@/configs/icons'

export type DiagramKind = 'flowchart' | 'cycle' | 'pyramid' | 'hub-spoke' | 'matrix-2x2'

export interface DiagramItem {
  label: string
  detail?: string
}

export interface BuildVectorDiagramOptions {
  title: string
  kind: DiagramKind
  items: DiagramItem[]
  theme: SlideTheme
  background?: SlideBackground
  viewportSize?: number
  viewportRatio?: number
  t?: (key: string) => string
}

export const DIAGRAM_KIND_NAME_KEYS: Record<DiagramKind, string> = {
  'flowchart': 'Flowchart',
  'cycle': 'Cycle',
  'pyramid': 'Pyramid',
  'hub-spoke': 'Hub & Spoke',
  'matrix-2x2': '2x2 Matrix',
}

interface BoxRect {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Compute a point `clearance` px outside the boundary of `box` along the ray from `box`'s center toward `(tx, ty)`.
 */
const rectEdgePoint = (box: BoxRect, tx: number, ty: number, clearance = 6): [number, number] => {
  const cx = box.left + box.width / 2
  const cy = box.top + box.height / 2
  const dx = tx - cx
  const dy = ty - cy
  const dist = Math.hypot(dx, dy)
  if (dist < 1e-3) return [cx, cy]
  const ux = dx / dist
  const uy = dy / dist
  const halfW = box.width / 2
  const halfH = box.height / 2
  const scaleX = Math.abs(ux) > 1e-6 ? halfW / Math.abs(ux) : Infinity
  const scaleY = Math.abs(uy) > 1e-6 ? halfH / Math.abs(uy) : Infinity
  const t = Math.min(scaleX, scaleY) + clearance
  return [Math.round((cx + ux * t) * 10) / 10, Math.round((cy + uy * t) * 10) / 10]
}

const buildTierPalette = (tokens: LayoutTokens, count: number): Array<{ fill: string; text: string }> => {
  const bases = [
    tokens.badgeFill,
    tokens.secondaryBadgeFill,
    tokens.palette[2] || tinycolor.mix(tokens.badgeFill, tokens.secondaryBadgeFill, 45).toHexString(),
    tokens.palette[3] || (tokens.isDark ? tinycolor(tokens.badgeFill).lighten(12).toHexString() : tinycolor(tokens.badgeFill).darken(14).toHexString()),
    tokens.palette[4] || tinycolor.mix(tokens.secondaryBadgeFill, tokens.surfaceColor, 20).toHexString(),
    tokens.palette[5] || tinycolor.mix(tokens.badgeFill, tokens.surfaceColor, 22).toHexString(),
  ]
  const out: Array<{ fill: string; text: string }> = []
  for (let i = 0; i < count; i++) {
    const base = bases[i % bases.length]
    const fill = tinycolor.readability(base, tokens.bgHex) >= 1.8
      ? base
      : ensureContrast(base, tokens.bgHex, 2.5)
    out.push({ fill, text: readableOnFill(fill) })
  }
  return out
}

export function buildVectorDiagramSlide(opts: BuildVectorDiagramOptions): Slide {
  const tr = opts.t || ((key: string) => key)
  const W = opts.viewportSize || 1000
  const H = W * (opts.viewportRatio || 0.5625)
  const sx = (x: number) => Math.round(x * (W / 1000) * 10) / 10
  const sy = (y: number) => Math.round(y * (H / 562.5) * 10) / 10
  const fs = (px: number) => Math.max(14, Math.round(px * Math.min(W / 1000, H / 562.5)))

  const tokens = resolveLayoutTokens(opts.theme, opts.background)
  const nextId = (prefix: string) => `${prefix}-${nanoid(7)}`

  const rawItems = (opts.items || [])
    .map(it => ({
      label: String(it?.label || '').trim(),
      detail: String(it?.detail || '').trim(),
    }))
    .filter(it => it.label)
    .slice(0, 6)

  const rect = (
    left: number,
    top: number,
    width: number,
    height: number,
    fill: string,
    extra?: { id?: string; radius?: number; outlineColor?: string; outlineWidth?: number; label?: string; labelSize?: number; labelColor?: string },
  ): PPTShapeElement => {
    const w = sx(width)
    const h = sy(height)
    const hasRadius = Boolean(extra?.radius && extra.radius > 0)
    const labelColor = extra?.labelColor || tokens.badgeText
    return {
      type: 'shape',
      id: extra?.id || nextId('dsh'),
      left: sx(left),
      top: sy(top),
      width: w,
      height: h,
      rotate: 0,
      viewBox: hasRadius ? [w, h] : [200, 200],
      path: hasRadius ? roundedRectPath(w, h, extra!.radius!) : RECT_PATH,
      fill,
      fixedRatio: false,
      ...(extra?.outlineColor ? { outline: { width: extra.outlineWidth ?? 1.5, style: 'solid', color: extra.outlineColor } } : {}),
      ...(extra?.label
        ? {
            text: {
              content: `<p style="text-align: center;"><span style="font-size: ${fs(extra.labelSize ?? 16)}px; color: ${labelColor};${tokens.fontStyle}"><strong>${escapeHtml(extra.label)}</strong></span></p>`,
              defaultFontName: tokens.fontName,
              defaultColor: labelColor,
              align: 'middle',
              lineHeight: 1.25,
              inset: [8, 12, 8, 12],
            },
          }
        : {}),
    }
  }

  const circle = (
    left: number,
    top: number,
    size: number,
    fill: string,
    extra?: { id?: string; outlineColor?: string; label?: string; labelSize?: number; labelColor?: string },
  ): PPTShapeElement => {
    const labelColor = extra?.labelColor || tokens.badgeText
    return {
      type: 'shape',
      id: extra?.id || nextId('dcr'),
      left: sx(left),
      top: sy(top),
      width: sx(size),
      height: sx(size),
      rotate: 0,
      viewBox: [200, 200],
      path: CIRCLE_PATH,
      fill,
      fixedRatio: true,
      ...(extra?.outlineColor ? { outline: { width: 1.5, style: 'solid', color: extra.outlineColor } } : {}),
      ...(extra?.label
        ? {
            text: {
              content: `<p style="text-align: center;"><span style="font-size: ${fs(extra.labelSize ?? 14)}px; color: ${labelColor};${tokens.fontStyle}"><strong>${escapeHtml(extra.label)}</strong></span></p>`,
              defaultFontName: tokens.fontName,
              defaultColor: labelColor,
              align: 'middle',
              lineHeight: 1.1,
              inset: [0, 0, 0, 0],
            },
          }
        : {}),
    }
  }

  const textBox = (
    left: number,
    top: number,
    width: number,
    height: number,
    paragraphs: Array<{ text: string; size: number; color: string; bold?: boolean; align?: 'left' | 'center' | 'right' }>,
    extra?: { defaultColor?: string; lineHeight?: number; textType?: PPTTextElement['textType']; vAlign?: PPTTextElement['vAlign'] },
  ): PPTTextElement => {
    const defaultColor = extra?.defaultColor || paragraphs[0]?.color || tokens.textOnBg
    const content = paragraphs.map(p => {
      const inner = escapeHtml(p.text)
      const styled = p.bold ? `<strong>${inner}</strong>` : inner
      const alignAttr = p.align ? ` style="text-align: ${p.align};"` : ''
      return `<p${alignAttr}><span style="font-size: ${fs(p.size)}px; color: ${p.color};${tokens.fontStyle}">${styled}</span></p>`
    }).join('')
    return {
      type: 'text',
      id: nextId('dtx'),
      left: sx(left),
      top: sy(top),
      width: sx(width),
      height: sy(height),
      rotate: 0,
      defaultFontName: tokens.fontName,
      defaultColor,
      lineHeight: extra?.lineHeight ?? 1.35,
      content,
      ...(extra?.textType ? { textType: extra.textType } : {}),
      ...(extra?.vAlign ? { vAlign: extra.vAlign, fixedHeight: true } : {}),
    }
  }

  const arrowLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    extra?: {
      color?: string
      width?: number
      startBinding?: LineBinding
      endBinding?: LineBinding
    },
  ): PPTLineElement => {
    const ax1 = sx(x1)
    const ay1 = sy(y1)
    const ax2 = sx(x2)
    const ay2 = sy(y2)
    const left = Math.min(ax1, ax2)
    const top = Math.min(ay1, ay2)
    return {
      type: 'line',
      id: nextId('dln'),
      left,
      top,
      width: extra?.width ?? 2.5,
      start: [Math.round((ax1 - left) * 10) / 10, Math.round((ay1 - top) * 10) / 10],
      end: [Math.round((ax2 - left) * 10) / 10, Math.round((ay2 - top) * 10) / 10],
      style: 'solid',
      color: extra?.color || tokens.accentOnBg,
      points: ['', 'arrow'],
      ...(extra?.startBinding ? { startBinding: extra.startBinding } : {}),
      ...(extra?.endBinding ? { endBinding: extra.endBinding } : {}),
    }
  }

  const titleText = String(opts.title || '').trim() || tr(DIAGRAM_KIND_NAME_KEYS[opts.kind] || 'Flowchart')
  const elements: PPTElement[] = [
    textBox(60, 38, 880, 50, [
      { text: titleText, size: 28, color: tokens.textOnBg, bold: true },
    ], { textType: 'title', lineHeight: 1.2 }),
    rect(60, 92, 64, 5, tokens.badgeFill, { radius: 2.5 }),
  ]

  const items = rawItems

  if (opts.kind === 'flowchart') {
    if (items.length <= 4) {
      const count = Math.max(1, items.length)
      const gap = 36
      const totalW = 880
      const cardW = Math.min(340, Math.floor((totalW - gap * (count - 1)) / count))
      const rowW = cardW * count + gap * (count - 1)
      const startX = Math.round(60 + (totalW - rowW) / 2)
      const cardH = 248
      const cardTop = 178
      const cardIds: string[] = []
      const connectors: PPTLineElement[] = []

      items.forEach((item, idx) => {
        const left = startX + idx * (cardW + gap)
        const cardId = nextId('dflow')
        cardIds.push(cardId)
        const accent = idx % 2 === 0 ? tokens.badgeFill : tokens.secondaryBadgeFill
        const accentText = idx % 2 === 0 ? tokens.badgeText : tokens.secondaryBadgeText
        elements.push(
          rect(left, cardTop, cardW, cardH, tokens.surfaceColor, { id: cardId, radius: 12, outlineColor: tokens.borderColor }),
          rect(left, cardTop, cardW, 5, accent),
          circle(left + Math.round((cardW - 40) / 2), cardTop + 24, 40, accent, { label: `0${idx + 1}`, labelSize: 15, labelColor: accentText }),
        )
        if (item.detail) {
          elements.push(
            textBox(left + 16, cardTop + 78, cardW - 32, 48, [
              { text: item.label, size: 17, color: tokens.textOnCard, bold: true, align: 'center' },
            ], { defaultColor: tokens.textOnCard, lineHeight: 1.25, textType: 'itemTitle' }),
            textBox(left + 16, cardTop + 132, cardW - 32, 98, [
              { text: item.detail, size: 14, color: tokens.mutedOnCard, align: 'center' },
            ], { defaultColor: tokens.mutedOnCard, lineHeight: 1.45, textType: 'item' }),
          )
        }
        else {
          elements.push(
            textBox(left + 16, cardTop + 88, cardW - 32, 128, [
              { text: item.label, size: 18, color: tokens.textOnCard, bold: true, align: 'center' },
            ], { defaultColor: tokens.textOnCard, lineHeight: 1.3, textType: 'itemTitle', vAlign: 'middle' }),
          )
        }
        if (idx > 0) {
          const prevRight = startX + (idx - 1) * (cardW + gap) + cardW
          connectors.push(
            arrowLine(prevRight + 6, cardTop + cardH / 2, left - 6, cardTop + cardH / 2, {
              startBinding: { elementId: cardIds[idx - 1], anchor: 'right' },
              endBinding: { elementId: cardId, anchor: 'left' },
            }),
          )
        }
      })
      elements.push(...connectors)
    }
    else {
      // 5 or 6 items: clean 2-row snake flowchart (top L->R, turn down on right, bottom R->L)
      const topCount = 3
      const gapX = 36
      const cardW = 269
      const cardH = 160
      const topY = 132
      const botY = 342
      const placed: Array<{ id: string; left: number; top: number }> = []
      items.forEach((item, idx) => {
        const isTop = idx < topCount
        const col = isTop ? idx : (topCount - 1 - (idx - topCount))
        const left = 60 + col * (cardW + gapX)
        const top = isTop ? topY : botY
        const cardId = nextId('dflow')
        placed.push({ id: cardId, left, top })
        const accent = idx % 2 === 0 ? tokens.badgeFill : tokens.secondaryBadgeFill
        const accentText = idx % 2 === 0 ? tokens.badgeText : tokens.secondaryBadgeText
        elements.push(
          rect(left, top, cardW, cardH, tokens.surfaceColor, { id: cardId, radius: 12, outlineColor: tokens.borderColor }),
          rect(left, top, cardW, 5, accent),
          circle(left + 16, top + 18, 34, accent, { label: `0${idx + 1}`, labelSize: 14, labelColor: accentText }),
        )
        if (item.detail) {
          elements.push(
            textBox(left + 60, top + 20, cardW - 76, 40, [
              { text: item.label, size: 16, color: tokens.textOnCard, bold: true },
            ], { defaultColor: tokens.textOnCard, lineHeight: 1.2, textType: 'itemTitle' }),
            textBox(left + 16, top + 68, cardW - 32, 78, [
              { text: item.detail, size: 14, color: tokens.mutedOnCard },
            ], { defaultColor: tokens.mutedOnCard, lineHeight: 1.4, textType: 'item' }),
          )
        }
        else {
          elements.push(
            textBox(left + 60, top + 24, cardW - 76, 114, [
              { text: item.label, size: 17, color: tokens.textOnCard, bold: true },
            ], { defaultColor: tokens.textOnCard, lineHeight: 1.3, textType: 'itemTitle', vAlign: 'middle' }),
          )
        }
      })
      for (let i = 0; i < placed.length - 1; i++) {
        const cur = placed[i]
        const nxt = placed[i + 1]
        if (cur.top === nxt.top && nxt.left > cur.left) {
          elements.push(arrowLine(cur.left + cardW + 6, cur.top + cardH / 2, nxt.left - 6, nxt.top + cardH / 2, {
            startBinding: { elementId: cur.id, anchor: 'right' },
            endBinding: { elementId: nxt.id, anchor: 'left' },
          }))
        }
        else if (cur.top === nxt.top && nxt.left < cur.left) {
          elements.push(arrowLine(cur.left - 6, cur.top + cardH / 2, nxt.left + cardW + 6, nxt.top + cardH / 2, {
            startBinding: { elementId: cur.id, anchor: 'left' },
            endBinding: { elementId: nxt.id, anchor: 'right' },
          }))
        }
        else {
          elements.push(arrowLine(cur.left + cardW / 2, cur.top + cardH + 6, nxt.left + cardW / 2, nxt.top - 6, {
            startBinding: { elementId: cur.id, anchor: 'bottom' },
            endBinding: { elementId: nxt.id, anchor: 'top' },
          }))
        }
      }
    }
  }
  else if (opts.kind === 'cycle') {
    const count = Math.max(2, items.length)
    const centerX = 500
    const centerY = 326
    const rx = count <= 4 ? 290 : 322
    const ry = count <= 4 ? 144 : 150
    const cardW = count <= 4 ? 224 : 194
    const cardH = count <= 4 ? 96 : 86

    // Center hub icon circle
    elements.push(
      circle(centerX - 40, centerY - 40, 80, tokens.surfaceColor, { outlineColor: tokens.borderColor }),
      buildIconShape('workflow', {
        id: nextId('dico'),
        left: sx(centerX - 18),
        top: sy(centerY - 18),
        size: sx(36),
        fill: tokens.accentOnCard,
      }),
    )

    const nodeBoxes: BoxRect[] = []
    items.forEach((item, idx) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * idx) / count
      const cx = Math.round(centerX + rx * Math.cos(angle))
      const cy = Math.round(centerY + ry * Math.sin(angle))
      const left = Math.max(40, Math.min(1000 - cardW - 40, cx - Math.round(cardW / 2)))
      const top = Math.max(114, Math.min(542 - cardH, cy - Math.round(cardH / 2)))
      nodeBoxes.push({ left, top, width: cardW, height: cardH })
      const accent = idx % 2 === 0 ? tokens.badgeFill : tokens.secondaryBadgeFill
      const accentText = idx % 2 === 0 ? tokens.badgeText : tokens.secondaryBadgeText
      elements.push(
        rect(left, top, cardW, cardH, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
        circle(left + 12, top + (item.detail ? 14 : Math.round((cardH - 30) / 2)), 30, accent, { label: `${idx + 1}`, labelSize: 14, labelColor: accentText }),
      )
      if (item.detail) {
        elements.push(
          textBox(left + 48, top + 12, cardW - 58, 30, [
            { text: item.label, size: 15, color: tokens.textOnCard, bold: true },
          ], { defaultColor: tokens.textOnCard, lineHeight: 1.2, textType: 'itemTitle' }),
          textBox(left + 12, top + 48, cardW - 24, cardH - 54, [
            { text: item.detail, size: 14, color: tokens.mutedOnCard },
          ], { defaultColor: tokens.mutedOnCard, lineHeight: 1.3, textType: 'item' }),
        )
      }
      else {
        elements.push(
          textBox(left + 50, top + 12, cardW - 62, cardH - 24, [
            { text: item.label, size: 16, color: tokens.textOnCard, bold: true },
          ], { defaultColor: tokens.textOnCard, lineHeight: 1.25, textType: 'itemTitle', vAlign: 'middle' }),
        )
      }
    })

    // Straight edge-to-edge arrows rendered AFTER cards with 6px outer clearance so every arrowhead is 100% visible
    if (nodeBoxes.length === 2) {
      const topCard = nodeBoxes[0]
      const botCard = nodeBoxes[1]
      const xRight = Math.min(topCard.left + topCard.width - 24, centerX + 74)
      const xLeft = Math.max(topCard.left + 24, centerX - 74)
      const yTop = topCard.top + topCard.height + 6
      const yBot = botCard.top - 6
      if (yBot - yTop >= 8) {
        elements.push(
          arrowLine(xRight, yTop, xRight, yBot),
          arrowLine(xLeft, yBot, xLeft, yTop),
        )
      }
    }
    else {
      for (let i = 0; i < nodeBoxes.length; i++) {
        const a = nodeBoxes[i]
        const b = nodeBoxes[(i + 1) % nodeBoxes.length]
        const aCx = a.left + a.width / 2
        const aCy = a.top + a.height / 2
        const bCx = b.left + b.width / 2
        const bCy = b.top + b.height / 2
        const [x1, y1] = rectEdgePoint(a, bCx, bCy, 6)
        const [x2, y2] = rectEdgePoint(b, aCx, aCy, 6)
        if (Math.hypot(x2 - x1, y2 - y1) >= 8) {
          elements.push(arrowLine(x1, y1, x2, y2))
        }
      }
    }
  }
  else if (opts.kind === 'pyramid') {
    const count = Math.max(1, items.length)
    const gap = 8
    const totalH = 384
    const tierH = Math.floor((totalH - gap * (count - 1)) / count)
    const startY = 128
    const centerX = 276
    const minW = 120
    const maxW = 420
    const tiers = buildTierPalette(tokens, count)

    items.forEach((item, idx) => {
      const y = startY + idx * (tierH + gap)
      const wTop = Math.round(minW + (idx / count) * (maxW - minW))
      const wBot = Math.round(minW + ((idx + 1) / count) * (maxW - minW))
      const trapLeft = Math.round(centerX - wBot / 2)
      const tier = tiers[idx]
      const sw = sx(wBot)
      const sh = sy(tierH)
      const trapEl: PPTShapeElement = {
        type: 'shape',
        id: nextId('dpyr'),
        left: sx(trapLeft),
        top: sy(y),
        width: sw,
        height: sh,
        rotate: 0,
        viewBox: [sw, sh],
        path: trapezoidPath(sx(wTop), sw, sh),
        fill: tier.fill,
        fixedRatio: false,
        text: {
          content: `<p style="text-align: center;"><span style="font-size: ${fs(14)}px; color: ${tier.text};${tokens.fontStyle}"><strong>0${idx + 1}</strong></span></p>`,
          defaultFontName: tokens.fontName,
          defaultColor: tier.text,
          align: 'middle',
          lineHeight: 1.15,
          inset: [4, 8, 4, 8],
        },
      }
      const rightEdge = Math.round(centerX + (wTop + wBot) / 4)
      const cardLeft = 524
      const cardW = 416
      elements.push(
        trapEl,
        rect(cardLeft, y, cardW, tierH, tokens.surfaceColor, { radius: 10, outlineColor: tokens.borderColor }),
        rect(cardLeft, y, 6, tierH, tier.fill),
      )
      if (item.detail) {
        elements.push(
          textBox(cardLeft + 20, y + 8, cardW - 34, 28, [
            { text: item.label, size: 16, color: tokens.textOnCard, bold: true },
          ], { defaultColor: tokens.textOnCard, lineHeight: 1.2, textType: 'itemTitle' }),
          textBox(cardLeft + 20, y + 36, cardW - 34, Math.max(24, tierH - 42), [
            { text: item.detail, size: 14, color: tokens.mutedOnCard },
          ], { defaultColor: tokens.mutedOnCard, lineHeight: 1.3, textType: 'item' }),
        )
      }
      else {
        elements.push(
          textBox(cardLeft + 20, y + 6, cardW - 34, Math.max(28, tierH - 12), [
            { text: item.label, size: 17, color: tokens.textOnCard, bold: true },
          ], { defaultColor: tokens.textOnCard, lineHeight: 1.25, textType: 'itemTitle', vAlign: 'middle' }),
        )
      }
      elements.push(arrowLine(rightEdge + 6, y + tierH / 2, cardLeft - 6, y + tierH / 2))
    })
  }
  else if (opts.kind === 'hub-spoke') {
    const leftCount = Math.ceil(items.length / 2)
    const rightCount = items.length - leftCount
    const hubW = 192
    const hubH = 116
    const hubLeft = 500 - hubW / 2
    const hubTop = 322 - hubH / 2
    const hubId = nextId('dhub')

    elements.push(
      rect(hubLeft, hubTop, hubW, hubH, tokens.badgeFill, {
        id: hubId,
        radius: 18,
        label: titleText.slice(0, 32),
        labelSize: 17,
        labelColor: tokens.badgeText,
      }),
    )

    const connectors: PPTLineElement[] = []

    const placeColumn = (colItems: DiagramItem[], side: 'left' | 'right', indexOffset: number) => {
      const count = colItems.length
      if (!count) return
      const colW = 282
      const colLeft = side === 'left' ? 60 : 658
      const totalH = 384
      const gap = 16
      const cardH = Math.min(136, Math.floor((totalH - gap * (count - 1)) / count))
      const blockH = cardH * count + gap * (count - 1)
      const startY = Math.round(130 + (totalH - blockH) / 2)

      colItems.forEach((item, idx) => {
        const y = startY + idx * (cardH + gap)
        const cardId = nextId('dspk')
        const accent = (indexOffset + idx) % 2 === 0 ? tokens.badgeFill : tokens.secondaryBadgeFill
        elements.push(
          rect(colLeft, y, colW, cardH, tokens.surfaceColor, { id: cardId, radius: 12, outlineColor: tokens.borderColor }),
          rect(side === 'left' ? colLeft + colW - 6 : colLeft, y, 6, cardH, accent),
        )
        if (item.detail) {
          elements.push(
            textBox(colLeft + 18, y + 12, colW - 36, 30, [
              { text: item.label, size: 16, color: tokens.textOnCard, bold: true },
            ], { defaultColor: tokens.textOnCard, lineHeight: 1.2, textType: 'itemTitle' }),
            textBox(colLeft + 18, y + 44, colW - 36, Math.max(30, cardH - 52), [
              { text: item.detail, size: 14, color: tokens.mutedOnCard },
            ], { defaultColor: tokens.mutedOnCard, lineHeight: 1.35, textType: 'item' }),
          )
        }
        else {
          elements.push(
            textBox(colLeft + 18, y + 12, colW - 36, Math.max(36, cardH - 24), [
              { text: item.label, size: 17, color: tokens.textOnCard, bold: true },
            ], { defaultColor: tokens.textOnCard, lineHeight: 1.25, textType: 'itemTitle', vAlign: 'middle' }),
          )
        }
        connectors.push(
          side === 'left'
            ? arrowLine(hubLeft - 6, hubTop + hubH / 2, colLeft + colW + 6, y + cardH / 2, {
                startBinding: { elementId: hubId, anchor: 'left' },
                endBinding: { elementId: cardId, anchor: 'right' },
              })
            : arrowLine(hubLeft + hubW + 6, hubTop + hubH / 2, colLeft - 6, y + cardH / 2, {
                startBinding: { elementId: hubId, anchor: 'right' },
                endBinding: { elementId: cardId, anchor: 'left' },
              }),
        )
      })
    }

    placeColumn(items.slice(0, leftCount), 'left', 0)
    placeColumn(items.slice(leftCount, leftCount + rightCount), 'right', leftCount)
    elements.push(...connectors)
  }
  else {
    // matrix-2x2 (supports 2-4 quadrants; if 5-6 items passed, merges extras cleanly into the 4 quadrants)
    const quadItems: DiagramItem[] = items.length <= 4
      ? items
      : [0, 1, 2, 3].map(qIdx => {
          const group = items.filter((_, i) => Math.min(3, Math.floor((i * 4) / items.length)) === qIdx)
          if (group.length === 1) return group[0]
          return {
            label: group[0].label,
            detail: [
              group[0].detail,
              ...group.slice(1).map(g => (g.detail ? `${g.label}: ${g.detail}` : g.label)),
            ].filter(Boolean).join(' · '),
          }
        })

    elements.push(
      textBox(390, 100, 220, 24, [
        { text: tr('High Impact'), size: 14, color: tokens.accentOnBg, bold: true, align: 'center' },
      ], { defaultColor: tokens.accentOnBg, lineHeight: 1.15 }),
    )
    const coords = [
      { left: 78, top: 140, accent: tokens.badgeFill, titleColor: tokens.accentOnCard, badgeText: tokens.badgeText },
      { left: 520, top: 140, accent: tokens.secondaryBadgeFill, titleColor: tokens.secondaryOnCard, badgeText: tokens.secondaryBadgeText },
      { left: 78, top: 332, accent: tokens.secondaryBadgeFill, titleColor: tokens.secondaryOnCard, badgeText: tokens.secondaryBadgeText },
      { left: 520, top: 332, accent: tokens.badgeFill, titleColor: tokens.accentOnCard, badgeText: tokens.badgeText },
    ]
    quadItems.forEach((item, idx) => {
      const c = coords[idx]
      elements.push(
        rect(c.left, c.top, 402, 160, tokens.surfaceColor, { radius: 12, outlineColor: tokens.borderColor }),
        rect(c.left, c.top, 6, 160, c.accent),
        circle(c.left + 20, c.top + (item.detail ? 16 : 65), 30, c.accent, { label: `0${idx + 1}`, labelSize: 14, labelColor: c.badgeText }),
      )
      if (item.detail) {
        elements.push(
          textBox(c.left + 60, c.top + 16, 324, 34, [
            { text: item.label, size: 17, color: c.titleColor, bold: true },
          ], { defaultColor: c.titleColor, lineHeight: 1.2, textType: 'itemTitle' }),
          textBox(c.left + 20, c.top + 58, 364, 88, [
            { text: item.detail, size: 14, color: tokens.textOnCard },
          ], { defaultColor: tokens.textOnCard, lineHeight: 1.45, textType: 'item' }),
        )
      }
      else {
        elements.push(
          textBox(c.left + 60, c.top + 20, 324, 120, [
            { text: item.label, size: 18, color: c.titleColor, bold: true },
          ], { defaultColor: c.titleColor, lineHeight: 1.3, textType: 'itemTitle', vAlign: 'middle' }),
        )
      }
    })
    // Axis arrows drawn after cards cleanly inside the 20px central gutter
    elements.push(
      arrowLine(500, 498, 500, 128),
      arrowLine(74, 316, 926, 316),
      textBox(78, 504, 240, 26, [
        { text: tr('Low Effort'), size: 14, color: tokens.mutedOnBg, bold: true, align: 'left' },
      ], { defaultColor: tokens.mutedOnBg, lineHeight: 1.15 }),
      textBox(682, 504, 240, 26, [
        { text: tr('High Effort'), size: 14, color: tokens.mutedOnBg, bold: true, align: 'right' },
      ], { defaultColor: tokens.mutedOnBg, lineHeight: 1.15 }),
    )
  }

  return {
    id: nanoid(10),
    type: 'content',
    background: JSON.parse(JSON.stringify(tokens.baseBackground)),
    elements,
  }
}
