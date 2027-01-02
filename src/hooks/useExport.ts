import { t } from '@/i18n'
import { createVNode, render, computed, getCurrentScope, onScopeDispose, ref } from 'vue'
import { storeToRefs } from 'pinia'
import pptxgen from 'pptxgenjs'
import tinycolor from 'tinycolor2'
import { toPng, toJpeg } from 'html-to-image'
import { useSlidesStore } from '@/store'
import type { PPTElementOutline, PPTElementShadow, PPTElementLink, Slide } from '@/types/slides'
import { getElementRange, getLineElementPath, getTableSubThemeColor } from '@/utils/element'
import { DEFAULT_JP_FONT_FACE, isBoldFontWeight, normalizeExportFontFace, resolveExportDefaultFontFace } from '@/utils/exportFont'
import { computeImageClipExportGeometry } from '@/utils/exportImageClip'
import { applyParagraphSpacing, computeBorderlessTextExportWidth, isBalancedTitleElement, preventExportTitleOrphan } from '@/utils/exportTextSpacing'
import { embedFontsInPptxBlob } from '@/utils/embedPptxFonts'
import { loadInterFontFamily } from '@/utils/interFontAssets'
import { type AST, toAST } from '@/utils/htmlParser'
import { type SvgPoints, toPoints } from '@/utils/svgPathParser'
import { encrypt } from '@/utils/crypto'
import { svg2Base64 } from '@/utils/svg2Base64'
import message from '@/utils/message'
import { triggerBlobDownload } from '@/utils/downloadBlob'
import { computePptxExportMetrics } from '@/utils/deckViewport'
import { buildExportFilename, resolveExportTitle } from '@/utils/exportFilename'
import { host } from '@/embed'

import BaseLatexElement from '@/views/components/element/LatexElement/BaseLatexElement.vue'
import BaseShapeElement from '@/views/components/element/ShapeElement/BaseShapeElement.vue'

interface ExportImageConfig {
  quality: number
  width: number
  fontEmbedCSS?: string
}

export interface ExportStatusState {
  state: 'idle' | 'success' | 'error'
  fileName: string
  downloadUrl: string
  error: string
}

const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
const PPTX_WRITE_TIMEOUT_MS = 60_000

const writePptxWithTimeout = (pptx: pptxgen, timeoutMs = PPTX_WRITE_TIMEOUT_MS): Promise<Blob> => {
  return new Promise<Blob>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Export timed out')), timeoutMs)
    Promise.resolve()
      .then(() => pptx.write({ outputType: 'blob' }) as Promise<Blob>)
      .then(blob => {
        clearTimeout(timer)
        resolve(new Blob([blob], { type: PPTX_MIME }))
      })
      .catch(err => {
        clearTimeout(timer)
        reject(err)
      })
  })
}

export default () => {
  const slidesStore = useSlidesStore()
  const { slides, theme, viewportRatio, title, viewportSize } = storeToRefs(slidesStore)

  const defaultFontSize = 16

  const ratioPx2Inch = computed(() => {
    return computePptxExportMetrics(viewportSize.value, viewportRatio.value).ratioPx2Inch
  })
  const ratioPx2Pt = computed(() => {
    return computePptxExportMetrics(viewportSize.value, viewportRatio.value).ratioPx2Pt
  })

  const exporting = ref(false)
  const exportStatus = ref<ExportStatusState>({
    state: 'idle',
    fileName: '',
    downloadUrl: '',
    error: '',
  })
  let disposed = false

  const clearExportStatus = () => {
    if (exportStatus.value.downloadUrl) {
      URL.revokeObjectURL(exportStatus.value.downloadUrl)
    }
    exportStatus.value = { state: 'idle', fileName: '', downloadUrl: '', error: '' }
  }

  if (getCurrentScope()) {
    onScopeDispose(() => {
      disposed = true
      clearExportStatus()
    })
  }

  const recordExportSuccess = (blob: Blob, fileName: string) => {
    if (disposed) return
    if (exportStatus.value.downloadUrl) {
      URL.revokeObjectURL(exportStatus.value.downloadUrl)
    }
    exportStatus.value = {
      state: 'success',
      fileName,
      downloadUrl: URL.createObjectURL(blob),
      error: '',
    }
  }

  const recordExportError = (errorText: string) => {
    if (disposed) return
    if (exportStatus.value.downloadUrl) {
      URL.revokeObjectURL(exportStatus.value.downloadUrl)
    }
    exportStatus.value = {
      state: 'error',
      fileName: '',
      downloadUrl: '',
      error: errorText,
    }
  }

  const saveBlob = (blob: Blob, filename: string) => {
    if (host?.downloadBlob) {
      host.downloadBlob(blob, filename)
      return
    }
    triggerBlobDownload(blob, filename)
  }

  const yieldToPaint = () => new Promise<void>(resolve => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      resolve()
    }
    const timer = setTimeout(finish, 100)
    requestAnimationFrame(() => {
      clearTimeout(timer)
      setTimeout(finish, 0)
    })
  })

  const setPPTXLayout = (pptx: pptxgen) => {
    if (viewportRatio.value === 0.625) pptx.layout = 'LAYOUT_16x10'
    else if (viewportRatio.value === 0.75) pptx.layout = 'LAYOUT_4x3'
    else {
      const { slideWidthInches, slideHeightInches } = computePptxExportMetrics(viewportSize.value, viewportRatio.value)
      const layoutName = 'PPTIST_CUSTOM_LAYOUT'
      pptx.defineLayout({
        name: layoutName,
        width: slideWidthInches,
        height: slideHeightInches,
      })
      pptx.layout = layoutName
    }
  }

  // 导出图片
  const exportImage = (domRef: HTMLElement, format: string, quality: number, ignoreWebfont = true) => {
    exporting.value = true
    const toImage = format === 'png' ? toPng : toJpeg

    const foreignObjectSpans = domRef.querySelectorAll('foreignObject [xmlns]')
    foreignObjectSpans.forEach(spanRef => spanRef.removeAttribute('xmlns'))

    setTimeout(() => {
      const config: ExportImageConfig = {
        quality,
        width: 1600,
      }

      if (ignoreWebfont) config.fontEmbedCSS = ''

      toImage(domRef, config).then(async dataUrl => {
        const fileName = buildExportFilename(resolveExportTitle(host?.title, title.value), format)
        const blob = await fetch(dataUrl).then(r => r.blob())
        saveBlob(blob, fileName)
        exporting.value = false
        host?.exported?.(format)
        message.success(t('Exported {p0}', { p0: fileName }))
      }).catch(() => {
        exporting.value = false
        message.error(t('导出图片失败'))
      })
    }, 200)
  }

  // 导出图片版PPTX
  const exportImagePPTX = async (domRefs: NodeListOf<Element>, recordFormat = 'pptx-image') => {
    exporting.value = true
    clearExportStatus()
    await yieldToPaint()

    try {
      const pptx = new pptxgen()
      setPPTXLayout(pptx)

      const config: ExportImageConfig = {
        quality: 1,
        width: 1600,
      }

      const promiseArr = []
      for (const domRef of domRefs) {
        const foreignObjectSpans = domRef.querySelectorAll('foreignObject [xmlns]')
        foreignObjectSpans.forEach(spanRef => spanRef.removeAttribute('xmlns'))

        const promiseFunc = () => toJpeg((domRef as HTMLElement), config)
        promiseArr.push(promiseFunc)
      }

      const { slideWidthInches, slideHeightInches } = computePptxExportMetrics(viewportSize.value, viewportRatio.value)
      const imgs = await Promise.all(promiseArr.map(func => func()))
      for (const data of imgs) {
        const pptxSlide = pptx.addSlide()
        pptxSlide.addImage({
          data,
          x: 0,
          y: 0,
          w: slideWidthInches,
          h: slideHeightInches,
        })
      }
      const fileName = buildExportFilename(resolveExportTitle(host?.title, title.value), 'pptx')
      const blob = await writePptxWithTimeout(pptx)
      recordExportSuccess(blob, fileName)
      saveBlob(blob, fileName)
      exporting.value = false
      host?.exported?.(recordFormat)
      message.success(t('Exported {p0}', { p0: fileName }))
      return true
    }
    catch {
      exporting.value = false
      const errText = t('导出失败')
      recordExportError(errText)
      message.error(errText)
      return false
    }
  }
  
  // 导出pptist文件（特有 .pptist 后缀文件）
  const exportSpecificFile = (_slides: Slide[]) => {
    const resolvedTitle = resolveExportTitle(host?.title, title.value)
    const json = {
      title: resolvedTitle,
      width: viewportSize.value,
      height: viewportSize.value * viewportRatio.value,
      theme: theme.value,
      slides: _slides,
    }
    const fileName = buildExportFilename(resolvedTitle, 'pptist')
    const blob = new Blob([encrypt(JSON.stringify(json))], { type: '' })
    saveBlob(blob, fileName)
    host?.exported?.('pptist')
    message.success(t('Exported {p0}', { p0: fileName }))
  }
  
  // 导出JSON文件
  const exportJSON = () => {
    const resolvedTitle = resolveExportTitle(host?.title, title.value)
    const json = {
      title: resolvedTitle,
      width: viewportSize.value,
      height: viewportSize.value * viewportRatio.value,
      theme: theme.value,
      slides: slides.value,
    }
    const fileName = buildExportFilename(resolvedTitle, 'json')
    const blob = new Blob([JSON.stringify(json)], { type: '' })
    saveBlob(blob, fileName)
    host?.exported?.('json')
    message.success(t('Exported {p0}', { p0: fileName }))
  }

  // 格式化颜色值为 透明度 + HexString，供pptxgenjs使用
  const formatColor = (_color: string) => {
    if (!_color) {
      return {
        alpha: 0,
        color: '#000000',
      }
    }

    const c = tinycolor(_color)
    const alpha = c.getAlpha()
    const color = alpha === 0 ? '#ffffff' : c.setAlpha(1).toHexString()
    return {
      alpha,
      color,
    }
  }

  type FormatColor = ReturnType<typeof formatColor>

  // 将HTML字符串格式化为pptxgenjs所需的格式
  // 核心思路：将HTML字符串按样式分片平铺，每个片段需要继承祖先元素的样式信息，遇到块级元素需要换行
  const formatHTML = (html: string) => {
    const ast = toAST(html)
    let bulletFlag = false
    let indent = 0

    const slices: pptxgen.TextProps[] = []
    const parse = (obj: AST[], baseStyleObj: Record<string, string> = {}) => {

      for (const item of obj) {
        const isBlockTag = 'tagName' in item && ['div', 'li', 'p'].includes(item.tagName)

        if (isBlockTag && slices.length) {
          const lastSlice = slices[slices.length - 1]
          if (!lastSlice.options) lastSlice.options = {}
          lastSlice.options.breakLine = true
        }

        const styleObj = { ...baseStyleObj }
        const styleAttr = 'attributes' in item ? item.attributes.find(attr => attr.key === 'style') : null
        if (styleAttr && styleAttr.value) {
          let hasGradient = false
          const styleArr = styleAttr.value.split(';')
          for (const styleItem of styleArr) {
            const match = styleItem.match(/([^:]+):\s*(.+)/)
            if (match) {
              const [key, value] = [match[1].trim(), match[2].trim()]
              if (key && value) {
                if (key === 'background' && value.includes('linear-gradient')) {
                  hasGradient = true
                  const colorMatches = value.match(/#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}|rgba?\([^)]+\)/g)
                  if (colorMatches && colorMatches.length > 0) {
                    const colors = colorMatches.map(c => tinycolor(c))
                    const avgColor = colors.reduce((acc, c) => {
                      const rgb = c.toRgb()
                      return {
                        r: acc.r + rgb.r / colors.length,
                        g: acc.g + rgb.g / colors.length,
                        b: acc.b + rgb.b / colors.length,
                      }
                    }, { r: 0, g: 0, b: 0 })
                    styleObj['color'] = tinycolor(avgColor).toHexString()
                  }
                }
                else if (hasGradient && (key === 'background-clip' || key === '-webkit-background-clip' || (key === 'color' && value === 'transparent'))) {
                  continue
                }
                else styleObj[key] = value
              }
            }
          }
        }

        if ('tagName' in item) {
          if (item.tagName === 'em') {
            styleObj['font-style'] = 'italic'
          }
          if (item.tagName === 'strong') {
            styleObj['font-weight'] = 'bold'
          }
          if (item.tagName === 'sup') {
            styleObj['vertical-align'] = 'super'
          }
          if (item.tagName === 'sub') {
            styleObj['vertical-align'] = 'sub'
          }
          if (item.tagName === 'a') {
            const attr = item.attributes.find(attr => attr.key === 'href')
            styleObj['href'] = attr?.value || ''
          }
          if (item.tagName === 'ul') {
            styleObj['list-type'] = 'ul'
          }
          if (item.tagName === 'ol') {
            styleObj['list-type'] = 'ol'
          }
          if (item.tagName === 'li') {
            bulletFlag = true
          }
          if (item.tagName === 'p') {
            if ('attributes' in item) {
              const dataIndentAttr = item.attributes.find(attr => attr.key === 'data-indent')
              if (dataIndentAttr && dataIndentAttr.value) indent = +dataIndentAttr.value
            }
          }
        }

        if ('tagName' in item && item.tagName === 'br') {
          slices.push({ text: '', options: { breakLine: true } })
        }
        else if ('content' in item) {
          const text = item.content.replace(/&nbsp;/g, ' ').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/\n/g, '')
          const options: pptxgen.TextPropsOptions = {}

          if (styleObj['font-size']) {
            const parsedFontSize = parseFloat(styleObj['font-size'])
            if (Number.isFinite(parsedFontSize) && parsedFontSize > 0) {
              options.fontSize = parsedFontSize / ratioPx2Pt.value
            }
          }
          if (styleObj['color']) {
            options.color = formatColor(styleObj['color']).color
          }
          if (styleObj['background-color']) {
            options.highlight = formatColor(styleObj['background-color']).color
          }
          if (styleObj['text-decoration-line']) {
            if (styleObj['text-decoration-line'].indexOf('underline') !== -1) {
              options.underline = {
                color: options.color || '#000000',
                style: 'sng',
              }
            }
            if (styleObj['text-decoration-line'].indexOf('line-through') !== -1) {
              options.strike = 'sngStrike'
            }
          }
          if (styleObj['text-decoration']) {
            if (styleObj['text-decoration'].indexOf('underline') !== -1) {
              options.underline = {
                color: options.color || '#000000',
                style: 'sng',
              }
            }
            if (styleObj['text-decoration'].indexOf('line-through') !== -1) {
              options.strike = 'sngStrike'
            }
          }
          if (styleObj['vertical-align']) {
            if (styleObj['vertical-align'] === 'super') options.superscript = true
            if (styleObj['vertical-align'] === 'sub') options.subscript = true
          }
          if (styleObj['text-align']) options.align = styleObj['text-align'] as pptxgen.HAlign
          if (styleObj['font-weight']) options.bold = isBoldFontWeight(styleObj['font-weight'])
          if (styleObj['font-style']) options.italic = styleObj['font-style'] === 'italic'
          if (styleObj['font-family']) {
            const normalizedFace = normalizeExportFontFace(styleObj['font-family'])
            if (normalizedFace) options.fontFace = normalizedFace
          }
          if (styleObj['href']) options.hyperlink = { url: styleObj['href'] }

          if (bulletFlag && styleObj['list-type'] === 'ol') {
            options.bullet = { type: 'number', indent: (options.fontSize || (defaultFontSize / ratioPx2Pt.value)) * 1.25 }
            options.paraSpaceBefore = 0.1
            bulletFlag = false
          }
          if (bulletFlag && styleObj['list-type'] === 'ul') {
            options.bullet = { indent: (options.fontSize || (defaultFontSize / ratioPx2Pt.value)) * 1.25 }
            options.paraSpaceBefore = 0.1
            bulletFlag = false
          }
          if (indent) {
            options.indentLevel = indent
            indent = 0
          }

          slices.push({ text, options })
        }
        else if ('children' in item) parse(item.children, styleObj)
      }
    }
    parse(ast)
    return slices
  }

  type Points = Array<
    | { x: number; y: number; moveTo?: boolean }
    | { x: number; y: number; curve: { type: 'arc'; hR: number; wR: number; stAng: number; swAng: number } }
    | { x: number; y: number; curve: { type: 'quadratic'; x1: number; y1: number } }
    | { x: number; y: number; curve: { type: 'cubic'; x1: number; y1: number; x2: number; y2: number } }
    | { close: true }
  >

  // 将SVG路径信息格式化为pptxgenjs所需要的格式
  const formatPoints = (points: SvgPoints, scale = { x: 1, y: 1 }): Points => {
    return points.map(point => {
      if (point.close !== undefined) {
        return { close: true }
      }
      else if (point.type === 'M') {
        return {
          x: point.x / ratioPx2Inch.value * scale.x,
          y: point.y / ratioPx2Inch.value * scale.y,
          moveTo: true,
        }
      }
      else if (point.curve) {
        if (point.curve.type === 'cubic') {
          return {
            x: point.x / ratioPx2Inch.value * scale.x,
            y: point.y / ratioPx2Inch.value * scale.y,
            curve: {
              type: 'cubic',
              x1: (point.curve.x1 as number) / ratioPx2Inch.value * scale.x,
              y1: (point.curve.y1 as number) / ratioPx2Inch.value * scale.y,
              x2: (point.curve.x2 as number) / ratioPx2Inch.value * scale.x,
              y2: (point.curve.y2 as number) / ratioPx2Inch.value * scale.y,
            },
          }
        }
        else if (point.curve.type === 'quadratic') {
          return {
            x: point.x / ratioPx2Inch.value * scale.x,
            y: point.y / ratioPx2Inch.value * scale.y,
            curve: {
              type: 'quadratic',
              x1: (point.curve.x1 as number) / ratioPx2Inch.value * scale.x,
              y1: (point.curve.y1 as number) / ratioPx2Inch.value * scale.y,
            },
          }
        }
      }
      return {
        x: point.x / ratioPx2Inch.value * scale.x,
        y: point.y / ratioPx2Inch.value * scale.y,
      }
    })
  }

  // 获取阴影配置
  const getShadowOption = (shadow: PPTElementShadow): pptxgen.ShadowProps => {
    const c = formatColor(shadow.color)
    const { h, v } = shadow

    let offset = 4
    let angle = 45

    if (h === 0 && v === 0) {
      offset = 4
      angle = 45
    }
    else if (h === 0) {
      if (v > 0) {
        offset = v
        angle = 90
      }
      else {
        offset = -v
        angle = 270
      }
    }
    else if (v === 0) {
      if (h > 0) {
        offset = h
        angle = 1
      }
      else {
        offset = -h
        angle = 180
      }
    }
    else if (h > 0 && v > 0) {
      offset = Math.max(h, v)
      angle = 45
    }
    else if (h > 0 && v < 0) {
      offset = Math.max(h, -v)
      angle = 315
    }
    else if (h < 0 && v > 0) {
      offset = Math.max(-h, v)
      angle = 135
    }
    else if (h < 0 && v < 0) {
      offset = Math.max(-h, -v)
      angle = 225
    }

    return {
      type: 'outer',
      color: c.color.replace('#', ''),
      opacity: c.alpha,
      blur: shadow.blur / ratioPx2Pt.value,
      offset,
      angle,
    }
  }

  const dashTypeMap = {
    'solid': 'solid',
    'dashed': 'dash',
    'dotted': 'sysDot',
  }

  // 获取边框配置
  const getOutlineOption = (outline: PPTElementOutline): pptxgen.ShapeLineProps => {
    const c = formatColor(outline?.color || '#000000')
    
    return {
      color: c.color, 
      transparency: (1 - c.alpha) * 100,
      width: (outline.width || 1) / ratioPx2Pt.value, 
      dashType: outline.style ? dashTypeMap[outline.style] as 'solid' | 'dash' | 'sysDot' : 'solid',
    }
  }

  // 获取超链接配置
  const getLinkOption = (link: PPTElementLink): pptxgen.HyperlinkProps | null => {
    const { type, target } = link
    if (type === 'web') return { url: target }
    if (type === 'slide') {
      const index = slides.value.findIndex(slide => slide.id === target)
      if (index !== -1) return { slide: index + 1 }
    }

    return null
  }

  // 判断是否为Base64图片地址
  const isBase64Image = (url: string) => {
    const regex = /^data:image\/[^;]+;base64,/
    return url.match(regex) !== null
  }

  // 判断是否为SVG图片地址
  const isSVGImage = (url: string) => {
    const isSVGBase64 = /^data:image\/svg\+xml;base64,/.test(url)
    const isSVGUrl = /\.svg$/.test(url)
    return isSVGBase64 || isSVGUrl
  }

  // 导出PPTX文件
  const exportPPTX = async (_slides: Slide[], masterOverwrite: boolean, ignoreMedia: boolean, recordFormat = 'pptx'): Promise<boolean> => {
    exporting.value = true
    clearExportStatus()
    await yieldToPaint()
    const pptx = new pptxgen()
    try {
      const resolvedDefaultFontFace = resolveExportDefaultFontFace(_slides)
      const isJapaneseDeck = resolvedDefaultFontFace === DEFAULT_JP_FONT_FACE
      const themeFontFace = normalizeExportFontFace(theme.value?.fontName)
      const defaultFontFace = isJapaneseDeck ? resolvedDefaultFontFace : (themeFontFace || resolvedDefaultFontFace)
      setPPTXLayout(pptx)

    if (masterOverwrite) {
      const { color: bgColor, alpha: bgAlpha } = formatColor(theme.value.backgroundColor)
      pptx.defineSlideMaster({
        title: 'PPTIST_MASTER',
        background: { color: bgColor, transparency: (1 - bgAlpha) * 100 },
      })
    }

    for (const slide of _slides) {
      const pptxSlide = pptx.addSlide()

      if (slide.background) {
        const background = slide.background
        if (background.type === 'image' && background.image) {
          if (isSVGImage(background.image.src)) {
            const { slideWidthInches, slideHeightInches } = computePptxExportMetrics(viewportSize.value, viewportRatio.value)
            pptxSlide.addImage({
              data: background.image.src,
              x: 0,
              y: 0,
              w: slideWidthInches,
              h: slideHeightInches,
            })
          }
          else if (isBase64Image(background.image.src)) {
            pptxSlide.background = { data: background.image.src }
          }
          else {
            pptxSlide.background = { path: background.image.src }
          }
        }
        else if (background.type === 'solid' && background.color) {
          const c = formatColor(background.color)
          pptxSlide.background = { color: c.color, transparency: (1 - c.alpha) * 100 }
        }
        else if (background.type === 'gradient' && background.gradient) {
          const colors = background.gradient.colors
          const color1 = colors[0].color
          const color2 = colors[colors.length - 1].color
          const color = tinycolor.mix(color1, color2).toHexString()
          const c = formatColor(color)
          pptxSlide.background = { color: c.color, transparency: (1 - c.alpha) * 100 }
        }
      }
      if (slide.remark) {
        const doc = new DOMParser().parseFromString(slide.remark, 'text/html')
        const pList = doc.body.querySelectorAll('p')
        const text = []
        for (const p of pList) {
          const textContent = p.textContent
          text.push(textContent || '')
        }
        pptxSlide.addNotes(text.join('\n'))
      }

      if (!slide.elements) continue

      const slideElementBounds = slide.elements.map(item => {
        const range = getElementRange(item)
        return {
          id: item.id,
          left: range.minX,
          top: range.minY,
          width: range.maxX - range.minX,
          height: range.maxY - range.minY,
        }
      })

      for (const el of slide.elements) {
        if (el.type === 'text') {
          const paraSpaceBeforePt = el.paragraphSpace !== undefined
            ? el.paragraphSpace / ratioPx2Pt.value
            : (el.vAlign === 'middle' ? 0 : 5 / ratioPx2Pt.value)
          const rawTextProps = applyParagraphSpacing(formatHTML(el.content), paraSpaceBeforePt)
          const inset = el.inset || [10, 10, 10, 10]
          const exportWidthPx = computeBorderlessTextExportWidth(el, slideElementBounds, viewportSize.value, rawTextProps)
          const textProps = isBalancedTitleElement(el)
            ? preventExportTitleOrphan(rawTextProps, Math.max(0, exportWidthPx - inset[1] - inset[3]), defaultFontSize, ratioPx2Pt.value)
            : rawTextProps

          const options: pptxgen.TextPropsOptions = {
            x: el.left / ratioPx2Inch.value,
            y: el.top / ratioPx2Inch.value,
            w: exportWidthPx / ratioPx2Inch.value,
            h: el.height / ratioPx2Inch.value,
            fontSize: defaultFontSize / ratioPx2Pt.value,
            fontFace: defaultFontFace,
            color: '#000000',
            valign: el.vAlign || 'top',
            margin: [inset[3], inset[1], inset[2], inset[0]].map(item => item / ratioPx2Pt.value) as [number, number, number, number],
            lineSpacingMultiple: 1.5 / 1.25,
          }
          if (el.rotate) options.rotate = el.rotate
          if (el.wordSpace) options.charSpacing = el.wordSpace / ratioPx2Pt.value
          if (el.lineHeight) options.lineSpacingMultiple = el.lineHeight / 1.25
          if (el.fill) {
            const c = formatColor(el.fill)
            const opacity = el.opacity === undefined ? 1 : el.opacity
            options.fill = { color: c.color, transparency: (1 - c.alpha * opacity) * 100 }
          }
          if (el.defaultColor) options.color = formatColor(el.defaultColor).color
          if (el.defaultFontName) {
            const normalizedFace = normalizeExportFontFace(el.defaultFontName)
            if (normalizedFace) options.fontFace = normalizedFace
          }
          if (el.shadow) options.shadow = getShadowOption(el.shadow)
          if (el.outline?.width) options.line = getOutlineOption(el.outline)
          if (el.opacity !== undefined) options.transparency = (1 - el.opacity) * 100
          if (el.vertical) options.vert = 'eaVert'
          if (!el.fixedHeight) options.fit = 'resize'

          pptxSlide.addText(textProps, options)
        }

        else if (el.type === 'image') {
          const options: pptxgen.ImageProps = {
            x: el.left / ratioPx2Inch.value,
            y: el.top / ratioPx2Inch.value,
            w: el.width / ratioPx2Inch.value,
            h: el.height / ratioPx2Inch.value,
          }
          if (isBase64Image(el.src)) options.data = el.src
          else options.path = el.src

          if (el.flipH) options.flipH = el.flipH
          if (el.flipV) options.flipV = el.flipV
          if (el.rotate) options.rotate = el.rotate
          if (el.link) {
            const linkOption = getLinkOption(el.link)
            if (linkOption) options.hyperlink = linkOption
          }
          if (el.filters?.opacity) options.transparency = 100 - parseInt(el.filters?.opacity)
          if (el.clip) {
            if (el.clip.shape === 'ellipse') options.rounding = true

            const clipGeometry = computeImageClipExportGeometry(
              el.width,
              el.height,
              el.clip.range,
              ratioPx2Inch.value,
            )
            options.w = clipGeometry.w
            options.h = clipGeometry.h
            if (clipGeometry.sizing) options.sizing = clipGeometry.sizing
          }

          pptxSlide.addImage(options)
        }

        else if (el.type === 'shape') {
          if (el.special) {
            const container = document.createElement('div')
            const vm = createVNode(BaseShapeElement, { elementInfo: el }, null)
            render(vm, container)
            const svgRef = container.querySelector('svg')
            const base64SVG = svgRef ? svg2Base64(svgRef) : ''
            render(null, container)

            if (!base64SVG) continue

            const options: pptxgen.ImageProps = {
              data: base64SVG,
              x: el.left / ratioPx2Inch.value,
              y: el.top / ratioPx2Inch.value,
              w: el.width / ratioPx2Inch.value,
              h: el.height / ratioPx2Inch.value,
            }
            if (el.rotate) options.rotate = el.rotate
            if (el.flipH) options.flipH = el.flipH
            if (el.flipV) options.flipV = el.flipV
            if (el.link) {
              const linkOption = getLinkOption(el.link)
              if (linkOption) options.hyperlink = linkOption
            }

            pptxSlide.addImage(options)
          }
          else {
            // decks saved before cd96ce0d hold chat-drawn shapes with no path (a "guide-panel" with only a fill), and
            // every PPTX download of them threw "this.commands is not iterable" (5 tries by one user, 2026-11-26): such a
            // shape is exported as the rectangle the editor now makes of it
            const [vw, vh] = Array.isArray(el.viewBox) && el.viewBox[0] > 0 && el.viewBox[1] > 0 ? el.viewBox : [el.width || 1, el.height || 1]
            const scale = {
              x: el.width / vw,
              y: el.height / vh,
            }
            const fallbackRectPath = `M 0 0 L ${vw} 0 L ${vw} ${vh} L 0 ${vh} Z`
            const parsedPoints = typeof el.path === 'string' && el.path.trim() ? toPoints(el.path) : []
            const points = formatPoints(parsedPoints.length ? parsedPoints : toPoints(fallbackRectPath), scale)
  
            let fillColor = formatColor(el.fill)
            if (el.gradient) {
              const colors = el.gradient.colors
              const color1 = colors[0].color
              const color2 = colors[colors.length - 1].color
              const color = tinycolor.mix(color1, color2).toHexString()
              fillColor = formatColor(color)
            }
            if (el.pattern) fillColor = formatColor('#00000000')
            const opacity = el.opacity === undefined ? 1 : el.opacity
  
            const options: pptxgen.ShapeProps = {
              x: el.left / ratioPx2Inch.value,
              y: el.top / ratioPx2Inch.value,
              w: el.width / ratioPx2Inch.value,
              h: el.height / ratioPx2Inch.value,
              fill: { color: fillColor.color, transparency: (1 - fillColor.alpha * opacity) * 100 },
              points,
            }
            if (el.flipH) options.flipH = el.flipH
            if (el.flipV) options.flipV = el.flipV
            if (el.shadow) options.shadow = getShadowOption(el.shadow)
            if (el.outline?.width) options.line = getOutlineOption(el.outline)
            if (el.rotate) options.rotate = el.rotate
            if (el.link) {
              const linkOption = getLinkOption(el.link)
              if (linkOption) options.hyperlink = linkOption
            }

            pptxSlide.addShape('custGeom' as pptxgen.ShapeType, options)
          }
          if (el.text) {
            const paraSpaceBeforePt = el.text.paragraphSpace !== undefined
              ? el.text.paragraphSpace / ratioPx2Pt.value
              : (el.text.align === 'middle' ? 0 : 5 / ratioPx2Pt.value)
            const textProps = applyParagraphSpacing(formatHTML(el.text.content), paraSpaceBeforePt)
            const inset = el.text.inset || [10, 10, 10, 10]

            const options: pptxgen.TextPropsOptions = {
              x: el.left / ratioPx2Inch.value,
              y: el.top / ratioPx2Inch.value,
              w: computeBorderlessTextExportWidth(el, slideElementBounds, viewportSize.value, textProps) / ratioPx2Inch.value,
              h: el.height / ratioPx2Inch.value,
              fontSize: defaultFontSize / ratioPx2Pt.value,
              fontFace: defaultFontFace,
              color: '#000000',
              margin: [inset[3], inset[1], inset[2], inset[0]].map(item => item / ratioPx2Pt.value) as [number, number, number, number],
              valign: el.text.align,
            }
            if (el.rotate) options.rotate = el.rotate
            if (el.text.lineHeight) options.lineSpacingMultiple = el.text.lineHeight / 1.25
            if (el.text.defaultColor) options.color = formatColor(el.text.defaultColor).color
            if (el.text.defaultFontName) {
              const normalizedFace = normalizeExportFontFace(el.text.defaultFontName)
              if (normalizedFace) options.fontFace = normalizedFace
            }

            pptxSlide.addText(textProps, options)
          }
          if (el.pattern) {
            const options: pptxgen.ImageProps = {
              x: el.left / ratioPx2Inch.value,
              y: el.top / ratioPx2Inch.value,
              w: el.width / ratioPx2Inch.value,
              h: el.height / ratioPx2Inch.value,
            }
            if (isBase64Image(el.pattern)) options.data = el.pattern
            else options.path = el.pattern
  
            if (el.flipH) options.flipH = el.flipH
            if (el.flipV) options.flipV = el.flipV
            if (el.rotate) options.rotate = el.rotate
            if (el.link) {
              const linkOption = getLinkOption(el.link)
              if (linkOption) options.hyperlink = linkOption
            }

            pptxSlide.addImage(options)
          }
        }

        else if (el.type === 'line') {
          const path = getLineElementPath(el)
          const parsedPoints = toPoints(path)
          if (!parsedPoints.length) continue
          const points = formatPoints(parsedPoints)
          const { minX, maxX, minY, maxY } = getElementRange(el)
          const c = formatColor(el.color)

          const options: pptxgen.ShapeProps = {
            x: el.left / ratioPx2Inch.value,
            y: el.top / ratioPx2Inch.value,
            w: (maxX - minX) / ratioPx2Inch.value,
            h: (maxY - minY) / ratioPx2Inch.value,
            line: {
              color: c.color, 
              transparency: (1 - c.alpha) * 100,
              width: el.width / ratioPx2Pt.value, 
              dashType: dashTypeMap[el.style] as 'solid' | 'dash' | 'sysDot',
              beginArrowType: el.points[0] ? 'arrow' : 'none',
              endArrowType: el.points[1] ? 'arrow' : 'none',
            },
            points,
          }
          if (el.shadow) options.shadow = getShadowOption(el.shadow)

          pptxSlide.addShape('custGeom' as pptxgen.ShapeType, options)
        }

        else if (el.type === 'chart') {
          const chartData = []
          for (let i = 0; i < el.data.series.length; i++) {
            const item = el.data.series[i]
            chartData.push({
              name: `系列${i + 1}`,
              labels: el.data.labels,
              values: item,
            })
          }

          let chartColors: string[] = []
          if (el.themeColors.length === 10) chartColors = el.themeColors.map(color => formatColor(color).color)
          else if (el.themeColors.length === 1) chartColors = tinycolor(el.themeColors[0]).analogous(10).map(color => formatColor(color.toHexString()).color)
          else {
            const len = el.themeColors.length
            const supplement = tinycolor(el.themeColors[len - 1]).analogous(10 + 1 - len).map(color => color.toHexString())
            chartColors = [...el.themeColors.slice(0, len - 1), ...supplement].map(color => formatColor(color).color)
          }
          
          const options: pptxgen.IChartOpts = {
            x: el.left / ratioPx2Inch.value,
            y: el.top / ratioPx2Inch.value,
            w: el.width / ratioPx2Inch.value,
            h: el.height / ratioPx2Inch.value,
            chartColors: (el.chartType === 'pie' || el.chartType === 'ring') ? chartColors : chartColors.slice(0, el.data.series.length),
          }

          const textColor = formatColor(el.textColor || '#000000').color
          options.catAxisLabelColor = textColor
          options.valAxisLabelColor = textColor

          const fontSize = 14 / ratioPx2Pt.value
          options.catAxisLabelFontSize = fontSize
          options.valAxisLabelFontSize = fontSize
          if (isJapaneseDeck) {
            options.catAxisLabelFontFace = defaultFontFace
            options.valAxisLabelFontFace = defaultFontFace
          }
          
          if (el.fill || el.outline) {
            const plotArea: pptxgen.IChartPropsFillLine = {}
            if (el.fill) {
              plotArea.fill = { color: formatColor(el.fill).color }
            }
            if (el.outline) {
              plotArea.border = {
                pt: el.outline.width! / ratioPx2Pt.value,
                color: formatColor(el.outline.color!).color,
              }
            }
            options.plotArea = plotArea
          }

          if ((el.data.series.length > 1 && el.chartType !== 'scatter') || el.chartType === 'pie' || el.chartType === 'ring') {
            options.showLegend = true
            options.legendPos = 'b'
            options.legendColor = textColor
            options.legendFontSize = fontSize
            if (isJapaneseDeck) options.legendFontFace = defaultFontFace
          }

          let type = pptx.ChartType.bar
          if (el.chartType === 'bar') {
            type = pptx.ChartType.bar
            options.barDir = 'col'
            if (el.options?.stack) options.barGrouping = 'stacked'
          }
          else if (el.chartType === 'column') {
            type = pptx.ChartType.bar
            options.barDir = 'bar'
            if (el.options?.stack) options.barGrouping = 'stacked'
          }
          else if (el.chartType === 'line') {
            type = pptx.ChartType.line
            if (el.options?.lineSmooth) options.lineSmooth = true
          }
          else if (el.chartType === 'area') {
            type = pptx.ChartType.area
          }
          else if (el.chartType === 'radar') {
            type = pptx.ChartType.radar
          }
          else if (el.chartType === 'scatter') {
            type = pptx.ChartType.scatter
            options.lineSize = 0
          }
          else if (el.chartType === 'pie') {
            type = pptx.ChartType.pie
          }
          else if (el.chartType === 'ring') {
            type = pptx.ChartType.doughnut
            options.holeSize = 60
          }
          
          pptxSlide.addChart(type, chartData, options)
        }

        else if (el.type === 'table') {
          const hiddenCells = []
          for (let i = 0; i < el.data.length; i++) {
            const rowData = el.data[i]

            for (let j = 0; j < rowData.length; j++) {
              const cell = rowData[j]
              if (cell.colspan > 1 || cell.rowspan > 1) {
                for (let row = i; row < i + cell.rowspan; row++) {
                  for (let col = row === i ? j + 1 : j; col < j + cell.colspan; col++) hiddenCells.push(`${row}_${col}`)
                }
              }
            }
          }

          const tableData = []

          const theme = el.theme
          let themeColor: FormatColor | null = null
          let subThemeColors: FormatColor[] = []
          if (theme) {
            themeColor = formatColor(theme.color)
            subThemeColors = getTableSubThemeColor(theme.color).map(item => formatColor(item))
          }

          for (let i = 0; i < el.data.length; i++) {
            const row = el.data[i]
            const _row = []

            for (let j = 0; j < row.length; j++) {
              const cell = row[j]
              const parsedCellFontSize = cell.style?.fontsize ? parseFloat(cell.style.fontsize) : NaN
              const cellFontSizePx = Number.isFinite(parsedCellFontSize) && parsedCellFontSize > 0 ? parsedCellFontSize : 14
              const cellOptions: pptxgen.TableCellProps = {
                colspan: cell.colspan,
                rowspan: cell.rowspan,
                bold: cell.style?.bold || false,
                italic: cell.style?.em || false,
                underline: { style: cell.style?.underline ? 'sng' : 'none' },
                align: cell.style?.align || 'left',
                valign: 'middle',
                fontFace: normalizeExportFontFace(cell.style?.fontname) || defaultFontFace,
                fontSize: cellFontSizePx / ratioPx2Pt.value,
              }
              let fillColor: FormatColor | null = null
              if (theme && themeColor) {
                let c: FormatColor
                if (i % 2 === 0) c = subThemeColors[1]
                else c = subThemeColors[0]

                if (theme.rowHeader && i === 0) c = themeColor
                else if (theme.rowFooter && i === el.data.length - 1) c = themeColor
                else if (theme.colHeader && j === 0) c = themeColor
                else if (theme.colFooter && j === row.length - 1) c = themeColor

                fillColor = c
              }
              if (cell.style?.backcolor) fillColor = formatColor(cell.style.backcolor)
              if (fillColor) {
                const { color, alpha } = fillColor
                cellOptions.fill = theme && alpha < 1
                  ? { color: tinycolor.mix('#ffffff', color, alpha * 100).toHexString() }
                  : { color, transparency: (1 - alpha) * 100 }
              }
              if (cell.style?.color) cellOptions.color = formatColor(cell.style.color).color

              if (!hiddenCells.includes(`${i}_${j}`)) {
                _row.push({
                  text: cell.text,
                  options: cellOptions,
                })
              }
            }
            if (_row.length) tableData.push(_row)
          }

          const options: pptxgen.TableProps = {
            x: el.left / ratioPx2Inch.value,
            y: el.top / ratioPx2Inch.value,
            w: el.width / ratioPx2Inch.value,
            h: el.height / ratioPx2Inch.value,
            colW: el.colWidths.map(item => el.width * item / ratioPx2Inch.value),
          }
          if (el.rowHeights?.length && tableData.length === el.data.length) {
            const rowHeights = el.rowHeights
            options.rowH = el.data.map((_, rowIndex) => (rowHeights[rowIndex] || el.cellMinHeight) / ratioPx2Inch.value)
          }
          if (el.theme) options.fill = { color: '#ffffff' }
          if (el.outline.width && el.outline.color) {
            options.border = {
              type: el.outline.style === 'solid' ? 'solid' : 'dash',
              pt: el.outline.width / ratioPx2Pt.value,
              color: formatColor(el.outline.color).color,
            }
          }

          pptxSlide.addTable(tableData, options)
        }
        
        else if (el.type === 'latex') {
          const container = document.createElement('div')
          const vm = createVNode(BaseLatexElement, { elementInfo: el }, null)
          render(vm, container)
          const svgRef = container.querySelector('svg')
          const base64SVG = svgRef ? svg2Base64(svgRef) : ''
          render(null, container)

          if (!base64SVG) continue

          const options: pptxgen.ImageProps = {
            data: base64SVG,
            x: el.left / ratioPx2Inch.value,
            y: el.top / ratioPx2Inch.value,
            w: el.width / ratioPx2Inch.value,
            h: el.height / ratioPx2Inch.value,
          }
          if (el.link) {
            const linkOption = getLinkOption(el.link)
            if (linkOption) options.hyperlink = linkOption
          }

          pptxSlide.addImage(options)
        }
        
        else if (!ignoreMedia && (el.type === 'video' || el.type === 'audio')) {
          const options: pptxgen.MediaProps = {
            x: el.left / ratioPx2Inch.value,
            y: el.top / ratioPx2Inch.value,
            w: el.width / ratioPx2Inch.value,
            h: el.height / ratioPx2Inch.value,
            path: el.src,
            type: el.type,
          }
          if (el.type === 'video' && el.poster) options.cover = el.poster

          const extMatch = el.src.match(/\.([a-zA-Z0-9]+)(?:[\?#]|$)/)
          if (extMatch && extMatch[1]) options.extn = extMatch[1]
          else if (el.ext) options.extn = el.ext
          
          const videoExts = ['avi', 'mp4', 'm4v', 'mov', 'wmv']
          const audioExts = ['mp3', 'm4a', 'mp4', 'wav', 'wma']
          if (options.extn && [...videoExts, ...audioExts].includes(options.extn)) {
            pptxSlide.addMedia(options)
          }
        }
      }
      }
      const fileName = buildExportFilename(resolveExportTitle(host?.title, title.value), 'pptx')
      const rawBlob = await writePptxWithTimeout(pptx)
      let blob = rawBlob
      try {
        blob = await embedFontsInPptxBlob(rawBlob, ['Inter'], async () => [await loadInterFontFamily()])
      }
      catch {
        // Keep unembedded PPTX export usable if font asset fetch fails offline
      }
      recordExportSuccess(blob, fileName)
      saveBlob(blob, fileName)
      exporting.value = false
      host?.exported?.(recordFormat)
      message.success(t('Exported {p0}', { p0: fileName }))
      return true
    }
    catch {
      exporting.value = false
      const errText = t('导出失败')
      recordExportError(errText)
      message.error(errText)
      return false
    }
  }

  return {
    exporting,
    exportStatus,
    clearExportStatus,
    exportImage,
    exportImagePPTX,
    exportJSON,
    exportSpecificFile,
    exportPPTX,
  }
}
