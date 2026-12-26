/* eslint-env node */
import { test } from 'node:test'
import { Buffer } from 'node:buffer'
import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const importBundled = async (entryPoint) => {
  const built = await build({
    entryPoints: [entryPoint],
    tsconfig: 'tsconfig.app.json',
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
  })
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`)
}

const {
  resolveSavedViewportSize,
  resolveSavedViewportRatio,
  computePptxExportMetrics,
} = await importBundled('src/utils/deckViewport.ts')

const {
  sanitizeExportFilenameStem,
  resolveExportTitle,
  buildExportFilename,
} = await importBundled('src/utils/exportFilename.ts')

test('resolveSavedViewportSize preserves explicit saved viewportSize across 960, 1000, and 1280 decks', () => {
  assert.equal(resolveSavedViewportSize({ viewportSize: 960, viewportRatio: 0.5625, slides: [] }), 960)
  assert.equal(resolveSavedViewportSize({ viewportSize: 1000, viewportRatio: 0.5625, slides: [] }), 1000)
  assert.equal(resolveSavedViewportSize({ viewportSize: 1280, viewportRatio: 0.5625, slides: [] }), 1280)
  assert.equal(resolveSavedViewportRatio({ viewportRatio: 0.75 }), 0.75)
  assert.equal(resolveSavedViewportRatio({}), 0.5625)
})

test('resolveSavedViewportSize recovers 960x540 for legacy classic decks with full-bleed cover', () => {
  const legacySavedDeck = {
    session: { mode: '', edited: true },
    viewportRatio: 0.5625,
    slides: [
      {
        id: 'cover',
        elements: [
          { type: 'image', left: 0, top: 0, width: 960, height: 540 },
          { type: 'text', left: 64, top: 180, width: 620, height: 96 },
        ],
      },
      {
        id: 'slide-2',
        elements: [
          { type: 'text', left: 48, top: 40, width: 864, height: 64 },
          { type: 'text', left: 48, top: 130, width: 864, height: 340 },
        ],
      },
    ],
  }

  const resolvedWidth = resolveSavedViewportSize(legacySavedDeck)
  assert.equal(resolvedWidth, 960)

  // Verify PPTX export coordinates fill 100% of the slide (10in x 5.625in) instead of 96% (9.6in x 5.4in)
  const metrics = computePptxExportMetrics(resolvedWidth, resolveSavedViewportRatio(legacySavedDeck))
  const cover = legacySavedDeck.slides[0].elements[0]
  assert.equal(cover.width / metrics.ratioPx2Inch, metrics.slideWidthInches)
  assert.equal(cover.height / metrics.ratioPx2Inch, metrics.slideHeightInches)
  assert.equal(metrics.slideWidthInches, 10)
  assert.equal(metrics.slideHeightInches, 5.625)

  // Contrast with the bug condition (1000px viewport on 960px content => 96% coverage)
  const buggyMetrics = computePptxExportMetrics(1000, 0.5625)
  assert.equal(Number((cover.width / buggyMetrics.ratioPx2Inch / buggyMetrics.slideWidthInches).toFixed(2)), 0.96)
  assert.equal(Number((cover.height / buggyMetrics.ratioPx2Inch / buggyMetrics.slideHeightInches).toFixed(2)), 0.96)
})

test('resolveSavedViewportSize recovers 960x540 for legacy classic decks without a full-bleed cover', () => {
  const legacyClassicNoFullBleed = {
    session: { mode: '', edited: true },
    viewportRatio: 0.5625,
    slides: [
      {
        id: 'slide-1',
        elements: [
          { type: 'text', left: 48, top: 44, width: 864, height: 70 },
          { type: 'shape', left: 48, top: 140, width: 410, height: 350 },
          { type: 'image', left: 490, top: 140, width: 422, height: 350 },
        ],
      },
    ],
  }
  assert.equal(resolveSavedViewportSize(legacyClassicNoFullBleed), 960)
})

test('resolveSavedViewportSize keeps native 1000x562.5 decks at 1000 and recovers 1280x720 template decks', () => {
  const legacyNativeDeck = {
    session: { mode: 'native', edited: true },
    viewportRatio: 0.5625,
    slides: [
      {
        id: 'cover',
        elements: [
          { type: 'shape', left: 0, top: 0, width: 1000, height: 562.5 },
          { type: 'text', left: 60, top: 200, width: 880, height: 90 },
        ],
      },
    ],
  }
  assert.equal(resolveSavedViewportSize(legacyNativeDeck), 1000)

  const nativeMetrics = computePptxExportMetrics(1000, 0.5625)
  assert.equal(1000 / nativeMetrics.ratioPx2Inch, nativeMetrics.slideWidthInches)
  assert.equal(562.5 / nativeMetrics.ratioPx2Inch, nativeMetrics.slideHeightInches)

  const legacyWidescreenTemplate = {
    session: { mode: 'template', edited: true },
    viewportRatio: 0.5625,
    slides: [
      {
        id: 'slide-1',
        elements: [
          { type: 'image', left: 0, top: 0, width: 1280, height: 720 },
        ],
      },
    ],
  }
  assert.equal(resolveSavedViewportSize(legacyWidescreenTemplate), 1280)
})

test('resolveSavedViewportSize handles missing session metadata with full-bleed or flush 960 elements', () => {
  const sharedClassicDeck = {
    viewportRatio: 0.5625,
    slides: [
      {
        id: 'cover',
        elements: [
          { type: 'image', left: 0, top: 0, width: 960, height: 540 },
        ],
      },
    ],
  }
  assert.equal(resolveSavedViewportSize(sharedClassicDeck), 960)

  const sharedSplitClassicDeck = {
    viewportRatio: 0.5625,
    slides: [
      {
        id: 'split',
        elements: [
          { type: 'shape', left: 0, top: 0, width: 480, height: 540 },
          { type: 'image', left: 480, top: 0, width: 480, height: 540 },
        ],
      },
    ],
  }
  assert.equal(resolveSavedViewportSize(sharedSplitClassicDeck), 960)

  // A 1000x562.5 slide with standard 40px margins (left: 40, width: 920 -> right: 960) must stay 1000
  const sharedDefaultMarginedDeck = {
    viewportRatio: 0.5625,
    slides: [
      {
        id: 'margined',
        elements: [
          { type: 'text', left: 40, top: 40, width: 920, height: 80 },
          { type: 'shape', left: 40, top: 140, width: 920, height: 380 },
        ],
      },
    ],
  }
  assert.equal(resolveSavedViewportSize(sharedDefaultMarginedDeck), 1000)

  // A 1280x720 deck without session metadata or full-bleed cover still recovers 1280
  const sharedWidescreenDeck = {
    viewportRatio: 0.5625,
    slides: [
      {
        id: 'wide',
        elements: [
          { type: 'text', left: 60, top: 50, width: 1160, height: 90 },
          { type: 'image', left: 60, top: 180, width: 1160, height: 480 },
        ],
      },
    ],
  }
  assert.equal(resolveSavedViewportSize(sharedWidescreenDeck), 1280)

  // Decorative off-canvas bleed shapes must NOT veto an exact full-bleed 960x540 match
  const classicWithDecorativeBleed = {
    session: { mode: '', edited: true },
    viewportRatio: 0.5625,
    slides: [
      {
        id: 'cover',
        elements: [
          { type: 'image', left: 0, top: 0, width: 960, height: 540 },
          { type: 'text', left: 60, top: 180, width: 640, height: 96 },
        ],
      },
      {
        id: 'slide-2',
        elements: [
          { type: 'shape', left: 750, top: 350, width: 300, height: 300 },
          { type: 'text', left: 48, top: 80, width: 860, height: 320 },
        ],
      },
    ],
  }
  assert.equal(resolveSavedViewportSize(classicWithDecorativeBleed), 960)

  // A single vertically overflowing text box on a legacy 960x540 classic deck must stay 960, never 1280
  const classicWithTextOverflow = {
    session: { mode: '', edited: true },
    viewportRatio: 0.5625,
    slides: [
      {
        id: 'slide-1',
        elements: [
          { type: 'text', left: 48, top: 120, width: 864, height: 452 },
        ],
      },
    ],
  }
  assert.equal(resolveSavedViewportSize(classicWithTextOverflow), 960)

  // Built-in 1000x562.5 mock templates (slides.json + template_1..8.json) must NEVER be misclassified as 1280
  const mockDir = new URL('../public/mocks/', import.meta.url)
  const deckMockFiles = readdirSync(mockDir).filter(
    (f) => f === 'slides.json' || (f.startsWith('template_') && f.endsWith('.json')),
  )
  let checkedMocks = 0
  for (const name of deckMockFiles) {
    const raw = JSON.parse(readFileSync(new URL(name, mockDir), 'utf8'))
    const slides = Array.isArray(raw) ? raw : raw?.slides
    assert.ok(Array.isArray(slides) && slides.length > 0, `public/mocks/${name} must contain slides`)
    assert.equal(
      resolveSavedViewportSize({ viewportRatio: 0.5625, slides }),
      1000,
      `public/mocks/${name} must resolve to 1000`,
    )
    checkedMocks += 1
  }
  assert.ok(checkedMocks >= 9, `expected >= 9 built-in mock decks checked, got ${checkedMocks}`)
})

test('buildExportFilename sanitizes short titles with colons and caps raw 280-char prompts safely', () => {
  assert.equal(
    buildExportFilename('ChatSlide QA: Neighborhood Tool Library', 'pptx'),
    'ChatSlide QA Neighborhood Tool Library.pptx',
  )

  const rawPrompt =
    'Create a five-slide presentation titled "ChatSlide QA: Neighborhood Tool Library" explaining how residents borrow tools, organize weekend workshops, track lending inventory, reduce household waste, and build local community resilience with clear structure, practical examples, and concise statistics.'
  const built = buildExportFilename(rawPrompt, 'pptx')
  assert.ok(built.endsWith('.pptx'))
  assert.equal(built.includes('..pptx'), false, 'must not end with double dot before .pptx')
  for (const unsafe of [':', '"', '/', '\\', '?', '*', '<', '>', '|']) {
    assert.equal(built.includes(unsafe), false, `must strip unsafe char ${unsafe}`)
  }
  assert.ok(built.length <= 105, `filename length ${built.length} should stay <= 105 chars`)
  assert.ok(Buffer.byteLength(built, 'utf8') < 200, 'filename UTF-8 bytes must stay well under 255')
})

test('sanitizeExportFilenameStem strips trailing dots, unsafe chars, reserved names, and caps multi-byte UTF-8', () => {
  assert.equal(buildExportFilename('Q4 Results...', 'pptx'), 'Q4 Results.pptx')
  assert.equal(buildExportFilename('...///:::"?"...', 'pptx'), 'presentation.pptx')
  assert.equal(buildExportFilename('a/b\\c?d*e<f>g|h:i"j', 'pptx'), 'a b c d e f g h i j.pptx')
  assert.equal(buildExportFilename('CON', 'pptx'), 'deck_CON.pptx')
  assert.equal(buildExportFilename('CON.2026', 'pptx'), 'deck_CON.2026.pptx')
  assert.equal(buildExportFilename('CON .2026', 'pptx'), 'deck_CON .2026.pptx')
  assert.equal(buildExportFilename('Safe\u202extpp.exe', 'pptx'), 'Safextpp.exe.pptx')
  assert.equal(buildExportFilename('Title', '../pptx'), 'Title.pptx')
  assert.equal(buildExportFilename('   ', '.pptx'), 'presentation.pptx')
  assert.equal(sanitizeExportFilenameStem('Slide\nTitle\tOne\x00'), 'Slide Title One')

  const longCjk = '邻里工具图书馆社区共享运营方案与年度数据报告'.repeat(10)
  const cjkFile = buildExportFilename(longCjk, 'pptx')
  assert.ok(cjkFile.endsWith('.pptx'))
  assert.ok(Buffer.byteLength(cjkFile, 'utf8') <= 185, 'multi-byte UTF-8 filename must stay well under 255 bytes')
})

test('TemplateDeckPanel, App, snapshot store, and useExport persist/restore viewportSize and sanitize export filenames', () => {
  const panelSource = readFileSync('src/views/Editor/TemplateDeckPanel.vue', 'utf8')
  assert.ok(panelSource.includes('viewportSize: viewportSize.value'), 'TemplateDeckPanel must save viewportSize')
  assert.ok(panelSource.includes('resolveSavedViewportSize(saved)'), 'TemplateDeckPanel must restore viewportSize')
  assert.ok(panelSource.includes('watch([slides, theme, viewportSize, viewportRatio], save'), 'TemplateDeckPanel must watch viewportSize changes')
  assert.ok(panelSource.includes('resolveExportTitle(chatslide?.title, slidesStore.title)'), 'TemplateDeckPanel downloads must resolve latest host title')
  assert.ok(panelSource.includes("buildExportFilename(resolveExportTitle(chatslide?.title, slidesStore.title), 'pptx', 'deck')"), 'TemplateDeckPanel template download must use sanitized deck title')
  assert.ok(panelSource.includes('await downloadDeckUrl(') && panelSource.includes('chatslide.downloadBlob(blob, filename)'), 'TemplateDeckPanel template download must fetch blob and route via host downloadBlob')
  assert.equal(panelSource.includes("a.download = 'deck.pptx'"), false, 'TemplateDeckPanel must not hardcode deck.pptx')

  const appSource = readFileSync('src/App.vue', 'utf8')
  assert.ok(appSource.includes('resolveSavedViewportSize(saved)'), 'App viewDeck must restore viewportSize')
  assert.ok(appSource.includes('resolveSavedViewportRatio(saved)'), 'App viewDeck must restore viewportRatio')

  const snapshotSource = readFileSync('src/store/snapshot.ts', 'utf8')
  assert.ok(snapshotSource.includes('viewportSize: slidesStore.viewportSize'), 'snapshot store must save viewportSize')
  assert.ok(snapshotSource.includes('slidesStore.setViewportSize(snapshot.viewportSize)'), 'snapshot undo/redo must restore viewportSize')

  const exportSource = readFileSync('src/hooks/useExport.ts', 'utf8')
  assert.ok(exportSource.includes("buildExportFilename(resolveExportTitle(host?.title, title.value), 'pptx')"), 'useExport must sanitize PPTX filenames using latest host title')
  assert.equal(exportSource.includes('${title.value}.pptx'), false, 'useExport must not build raw title.pptx filenames')
})

test('resolveExportTitle prefers non-empty host title over stale store title', () => {
  assert.equal(resolveExportTitle('ChatSlide QA: Neighborhood Tool Library', 'Long raw prompt...'), 'ChatSlide QA: Neighborhood Tool Library')
  assert.equal(resolveExportTitle('   ', 'Fallback Store Title'), 'Fallback Store Title')
  assert.equal(resolveExportTitle(undefined, 'Standalone Title'), 'Standalone Title')
})
