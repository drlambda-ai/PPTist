/* eslint-env node */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const require = createRequire(import.meta.url)
const PptxGenJS = require('pptxgenjs')
const JSZip = require('jszip/dist/jszip.min.js')

const loadTsModule = async (relPath) => {
  const result = await build({
    entryPoints: [path.join(repoRoot, relPath)],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    tsconfig: path.join(repoRoot, 'tsconfig.app.json'),
  })
  const code = result.outputFiles[0].text
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
}

test('applyParagraphSpacing omits paraSpaceBefore on paragraph 0 and applies it only to subsequent paragraphs in PPTX XML', async () => {
  const { applyParagraphSpacing } = await loadTsModule('src/utils/exportTextSpacing.ts')

  const singlePara = applyParagraphSpacing(
    [{ text: 'Cover fresh scraps, or nitrogen-rich greens, with dry leaves or shredded cardboard.', options: { fontSize: 13.5 } }],
    3.75,
  )
  assert.equal(singlePara[0].options.paraSpaceBefore, undefined)

  const multiPara = applyParagraphSpacing(
    [
      { text: 'First paragraph', options: { fontSize: 13.5, breakLine: true } },
      { text: 'Second ', options: { fontSize: 13.5, bold: true } },
      { text: 'paragraph', options: { fontSize: 13.5, breakLine: true } },
      { text: 'Bullet item', options: { fontSize: 13.5, paraSpaceBefore: 0.1 } },
    ],
    3.75,
  )
  assert.equal(multiPara[0].options.paraSpaceBefore, undefined)
  assert.equal(multiPara[1].options.paraSpaceBefore, 3.75)
  assert.equal(multiPara[2].options.paraSpaceBefore, undefined)
  assert.equal(multiPara[3].options.paraSpaceBefore, 0.1)

  const pptx = new PptxGenJS()
  pptx.defineLayout({ name: 'CUSTOM', width: 10, height: 5.625 })
  pptx.layout = 'CUSTOM'
  const slide = pptx.addSlide()
  slide.addText(singlePara, { x: 1, y: 1, w: 4, h: 1, valign: 'top' })
  slide.addText(multiPara, { x: 1, y: 2.5, w: 4, h: 2, valign: 'top' })

  const buf = await pptx.write({ outputType: 'nodebuffer' })
  const zip = await JSZip.loadAsync(buf)
  const xml = await zip.file('ppt/slides/slide1.xml').async('string')
  const shapes = xml.split('<p:sp>').slice(1)
  assert.equal(shapes.length, 2)

  // Single-paragraph box must have NO <a:spcBef>
  assert.equal(shapes[0].includes('<a:spcBef>'), false, `single paragraph box must not emit <a:spcBef>: ${shapes[0]}`)

  // Multi-paragraph box: paragraph 0 has no <a:spcBef>, paragraph 1 has 375 (3.75pt), paragraph 2 keeps 10 (0.1pt)
  const paras = shapes[1].split('<a:p>').slice(1)
  assert.equal(paras.length, 3)
  assert.equal(paras[0].includes('<a:spcBef>'), false, 'paragraph 0 must not emit <a:spcBef>')
  assert.ok(paras[1].includes('<a:spcBef><a:spcPts val="375"/></a:spcBef>'), 'paragraph 1 must emit 3.75pt space before')
  assert.ok(paras[2].includes('<a:spcBef><a:spcPts val="10"/></a:spcBef>'), 'list item must preserve 0.1pt space before')
})

test('computeOverflowClearance preserves generous breathing room while protecting tightly stacked headings', async () => {
  const { computeOverflowClearance, computeOverflowShrinkFactor } = await loadTsModule('src/utils/exportTextSpacing.ts')

  // Body 2 -> Heading 3 starts with ~17px gap: preserve at least 12px clearance
  assert.equal(computeOverflowClearance(17.2), 12)
  // Heading 1 -> Body 1 starts with ~4px gap: do not shrink room below original 4px gap
  assert.equal(computeOverflowClearance(4), 4)
  // Pre-overlapping boxes still require 6px clearance
  assert.equal(computeOverflowClearance(-5), 6)

  // Overflow shrink factor steps down meaningfully (at least 5%) so repeated rounds converge
  const k = computeOverflowShrinkFactor(70, 74)
  assert.ok(k <= 0.95 && k >= 0.6, `expected k in [0.6, 0.95], got ${k}`)
  assert.equal(computeOverflowShrinkFactor(70, 68), 1)
})

test('TemplateDeckPanel embeds fonts in syncOnce thumbnails and does not abort fitOverflow on round 1', () => {
  const panel = readFileSync(path.join(repoRoot, 'src/views/Editor/TemplateDeckPanel.vue'), 'utf8')
  const syncStart = panel.indexOf('const syncOnce = async')
  const syncEnd = panel.indexOf('const syncToChatSlide', syncStart)
  assert.ok(syncStart !== -1 && syncEnd > syncStart)
  const syncBlock = panel.slice(syncStart, syncEnd)
  assert.ok(syncBlock.includes('waitForFontsReady(document.fonts'), 'syncOnce must wait for web fonts before snapshotting thumbnails')
  assert.ok(
    syncBlock.indexOf('await nextTick()') < syncBlock.indexOf('waitForFontsReady(document.fonts'),
    'syncOnce must mount off-screen slides via nextTick before awaiting document.fonts.ready',
  )
  assert.ok(syncBlock.includes('getFontEmbedCSSBounded('), 'syncOnce must embed @font-face CSS with a bounded timeout so thumbnails keep Inter without stalling')
  assert.equal(syncBlock.includes("fontEmbedCSS: ''"), false, 'syncOnce must not strip fontEmbedCSS')

  const fitStart = panel.indexOf('const fitOverflow =')
  const fitEnd = panel.indexOf('const hashOf =', fitStart)
  assert.ok(fitStart !== -1 && fitEnd > fitStart)
  const fitBlock = panel.slice(fitStart, fitEnd)
  assert.equal(
    fitBlock.includes('room <= e.height + 2 && round && !was'),
    false,
    'fitOverflow must not abort on round 1 while text still overflows room',
  )
  assert.ok(fitBlock.includes('computeOverflowClearance('))
  assert.ok(fitBlock.includes('computeOverflowShrinkFactor('))

  const exportSrc = readFileSync(path.join(repoRoot, 'src/hooks/useExport.ts'), 'utf8')
  assert.ok(exportSrc.includes('applyParagraphSpacing('))
  assert.ok(exportSrc.includes('computeBorderlessTextExportWidth('))
  assert.equal(exportSrc.includes('paraSpaceBefore:'), false, 'useExport must not set box-level paraSpaceBefore on paragraph 0')
})

test('computeBorderlessTextExportWidth adds clear-space slack for left-aligned borderless text without colliding', async () => {
  const { computeBorderlessTextExportWidth } = await loadTsModule('src/utils/exportTextSpacing.ts')

  const title = { id: 't1', left: 54.5, top: 32.7, width: 818.2, height: 96.3 }
  const firstRow = { id: 'r1', left: 54.5, top: 150, width: 340, height: 36 }
  const widened = computeBorderlessTextExportWidth(title, [title, firstRow], 960, [{ text: 'Long title', options: {} }])
  assert.equal(widened, 818.2 + 24)

  // Centered, right/justify, mixed-align, filled, bordered, rotated, vertical, or narrow elements stay unchanged
  assert.equal(
    computeBorderlessTextExportWidth(title, [title], 960, [{ text: 'Centered', options: { align: 'center' } }]),
    title.width,
  )
  assert.equal(
    computeBorderlessTextExportWidth(title, [title], 960, [{ text: 'Right', options: { align: 'right' } }]),
    title.width,
  )
  assert.equal(
    computeBorderlessTextExportWidth(title, [title], 960, [{ text: 'Justify', options: { align: 'justify' } }]),
    title.width,
  )
  assert.equal(
    computeBorderlessTextExportWidth(title, [title], 960, [
      { text: 'Left ', options: { align: 'left' } },
      { text: 'Center', options: { align: 'center' } },
    ]),
    title.width,
  )
  assert.equal(
    computeBorderlessTextExportWidth({ ...title, fill: '#ffffff' }, [title], 960, [{ text: 'Filled', options: {} }]),
    title.width,
  )
  assert.equal(
    computeBorderlessTextExportWidth({ ...title, outline: { width: 1 } }, [title], 960, [{ text: 'Boxed', options: {} }]),
    title.width,
  )
  assert.equal(
    computeBorderlessTextExportWidth({ ...title, rotate: 5 }, [title], 960, [{ text: 'Rotated', options: {} }]),
    title.width,
  )
  assert.equal(
    computeBorderlessTextExportWidth({ ...title, vertical: true }, [title], 960, [{ text: 'Vertical', options: {} }]),
    title.width,
  )
  assert.equal(
    computeBorderlessTextExportWidth({ ...title, width: 80 }, [title], 960, [{ text: 'Narrow', options: {} }]),
    80,
  )

  // Stops 8px short of a sibling in the same vertical band (and never shrinks when already within 8px)
  const sibling = { id: 's2', left: 890, top: 40, width: 50, height: 40 }
  const clamped = computeBorderlessTextExportWidth(title, [title, sibling], 960, [{ text: 'Long title', options: {} }])
  assert.equal(clamped, 890 - 8 - title.left)
  const tightSibling = { id: 's3', left: 876, top: 40, width: 50, height: 40 }
  assert.equal(
    computeBorderlessTextExportWidth(title, [title, tightSibling], 960, [{ text: 'Long title', options: {} }]),
    title.width,
  )

  // Slightly overlapping right-hand sibling blocks expansion instead of expanding over it
  const overlapSibling = { id: 's4', left: 868, top: 40, width: 80, height: 40 }
  assert.equal(
    computeBorderlessTextExportWidth(title, [title, overlapSibling], 960, [{ text: 'Long title', options: {} }]),
    title.width,
  )

  // Enclosing card container keeps text inside its right border (8px inner margin)
  const card = { id: 'c1', left: 40, top: 80, width: 400, height: 260 }
  const cardText = { id: 't2', left: 56, top: 96, width: 376, height: 60 }
  assert.equal(
    computeBorderlessTextExportWidth(cardText, [card, cardText], 960, [{ text: 'Card body', options: {} }]),
    376,
  )

  // Vertical divider line bounding box blocks expansion across the divider
  const leftCol = { id: 'lc', left: 50, top: 100, width: 422, height: 60 }
  const divider = { id: 'div', left: 480, top: 90, width: 2, height: 300 }
  assert.equal(
    computeBorderlessTextExportWidth(leftCol, [leftCol, divider], 960, [{ text: 'Left col', options: {} }]),
    422,
  )

  // Respects right slide margin (viewportWidth - 16)
  const nearRight = { id: 'nr', left: 100, top: 32, width: 836, height: 60 }
  assert.equal(
    computeBorderlessTextExportWidth(nearRight, [nearRight], 960, [{ text: 'Near edge', options: {} }]),
    844,
  )
})

test('imported shape titles use available room for the text overlay only', async () => {
  const { computeBorderlessTextExportWidth } = await loadTsModule('src/utils/exportTextSpacing.ts')
  const title = {
    id: 'title', left: 54.54547, top: 32.7272, width: 850.90907, height: 96.36373,
    fill: '', outline: { width: 0 }, rotate: 0,
  }
  const below = { left: 54.54547, top: 150, width: 850, height: 40 }
  const slices = [{ options: { fontSize: 27.75, bold: true, align: 'left' } }]
  const width = props => computeBorderlessTextExportWidth({ ...title, ...props }, [title, below], 960, slices)
  assert.equal(width({}), title.width + 24)
  for (const style of [{ gradient: { type: 'linear' } }, { pattern: 'image' }, { special: true }]) {
    assert.equal(width(style), title.width)
  }

  const source = readFileSync(path.join(repoRoot, 'src/hooks/useExport.ts'), 'utf8')
  const shape = source.slice(source.indexOf("else if (el.type === 'shape')"), source.indexOf("else if (el.type === 'line')"))
  const overlay = shape.indexOf('if (el.text)')
  assert.ok(overlay > 0)
  assert.ok(shape.slice(0, overlay).includes('w: el.width / ratioPx2Inch.value'))
  assert.ok(shape.slice(overlay).includes('w: computeBorderlessTextExportWidth(el, slideElementBounds, viewportSize.value, textProps) / ratioPx2Inch.value'))
})
