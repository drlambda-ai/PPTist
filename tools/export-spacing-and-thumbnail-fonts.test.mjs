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
  assert.equal(exportSrc.includes('paraSpaceBefore:'), false, 'useExport must not set box-level paraSpaceBefore on paragraph 0')
})
