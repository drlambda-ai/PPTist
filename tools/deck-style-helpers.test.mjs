import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import ts from 'typescript'

const root = fileURLToPath(new URL('../', import.meta.url))
const nodeRequire = createRequire(import.meta.url)

function loadTsModule(relPath) {
  const fullPath = path.join(root, relPath)
  const source = readFileSync(fullPath, 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: fullPath,
  })
  const mod = { exports: {} }
  const customRequire = (spec) => {
    if (spec.startsWith('@/')) {
      const target = `src/${spec.slice(2)}`
      return loadTsModule(target.endsWith('.ts') ? target : `${target}.ts`)
    }
    if (spec.startsWith('./') || spec.startsWith('../')) {
      const resolved = path.relative(root, path.resolve(path.dirname(fullPath), spec))
      return loadTsModule(resolved.endsWith('.ts') ? resolved : `${resolved}.ts`)
    }
    return nodeRequire(spec)
  }
  const fn = new Function('exports', 'require', 'module', '__filename', '__dirname', outputText)
  fn(mod.exports, customRequire, mod, fullPath, path.dirname(fullPath))
  return mod.exports
}

const deps = {
  width: 960,
  height: 540,
  isBackdrop: (e) => e.type === 'image' && e.width >= 960 * 0.8 && e.height >= 540 * 0.8,
  isBand: () => false,
  elText: (e) => String(e.type === 'text' ? e.content || '' : e.text?.content || '').replace(/<[^>]+>/g, '').trim(),
  readingOrder: (sl) => sl.elements || [],
  copiedBackground: (sl) => sl.background,
}

test('describeReferencePageStyle extracts canvas base, card fill, accents, and readable body color over dark badges', () => {
  const { describeReferencePageStyle } = loadTsModule('src/utils/deckStyleHelpers.ts')
  const slide = {
    id: 'p2',
    background: { type: 'solid', color: '#FFFFFF' },
    elements: [
      { id: 'base', type: 'shape', left: 0, top: 0, width: 960, height: 540, fill: '#F3F7FA' },
      { id: 'panel', type: 'shape', left: 48, top: 120, width: 320, height: 372, fill: '#123047' },
      { id: 'card1', type: 'shape', left: 390, top: 120, width: 522, height: 180, fill: '#FFFFFF' },
      { id: 'card2', type: 'shape', left: 390, top: 312, width: 522, height: 180, fill: '#FFFFFF' },
      { id: 'badge1', type: 'shape', left: 406, top: 140, width: 38, height: 38, fill: '#087F8C' },
      {
        id: 'title',
        type: 'shape',
        left: 48,
        top: 32,
        width: 864,
        height: 52,
        fill: '',
        text: { defaultColor: '#123047', defaultFontName: 'Inter', content: '<p><span style="color: #123047; font-size: 32px; font-family: Inter;">November inflation</span></p>' },
      },
      {
        id: 'badgeText',
        type: 'shape',
        left: 406,
        top: 146,
        width: 38,
        height: 28,
        fill: '',
        text: { defaultColor: '#FFFFFF', defaultFontName: 'Inter', content: '<p><span style="color: #FFFFFF; font-size: 20px; font-family: Inter;">1</span></p>' },
      },
      {
        id: 'body1',
        type: 'shape',
        left: 462,
        top: 192,
        width: 420,
        height: 80,
        fill: '',
        text: { defaultColor: '#294456', defaultFontName: 'Inter', content: '<p><span style="color: #294456; font-size: 18px; font-family: Inter;">Consumer Price Index tracks household goods.</span></p>' },
      },
    ],
  }
  const summary = describeReferencePageStyle(slide, deps)
  assert.match(summary, /canvas #F3F7FA/)
  assert.match(summary, /card fill #FFFFFF/)
  assert.match(summary, /accents #123047, #087F8C/)
  assert.match(summary, /title #123047 \(Inter\)/)
  assert.match(summary, /body #294456 \(Inter\)/)
})

test('describeReferencePageStyle falls back to readable body color when only light text exists on white card', () => {
  const { describeReferencePageStyle } = loadTsModule('src/utils/deckStyleHelpers.ts')
  const slide = {
    id: 'p-min',
    background: { type: 'solid', color: '#FFFFFF' },
    elements: [
      { id: 'card', type: 'shape', left: 40, top: 100, width: 400, height: 200, fill: '#FFFFFF' },
      { id: 't', type: 'text', left: 40, top: 20, width: 400, height: 50, defaultColor: '#111111', content: '<p>Heading</p>' },
      { id: 'b', type: 'text', left: 50, top: 120, width: 380, height: 50, defaultColor: '#FFFFFF', content: '<p>Short</p>' },
    ],
  }
  const summary = describeReferencePageStyle(slide, deps)
  assert.doesNotMatch(summary, /body #FFFFFF/i)
})

test('variedLayoutHint gives page 1 a cover directive, assigns 20 distinct archetypes, rotates across passes, and avoids current layout family', () => {
  const { variedLayoutHint, describeSlideLayoutStructure } = loadTsModule('src/utils/deckStyleHelpers.ts')
  const cover = variedLayoutHint(0, 37)
  assert.match(cover, /cover slide/i)
  const coverRedo = variedLayoutHint(0, 37, 2)
  assert.match(coverRedo, /redo pass/i)
  const interior = Array.from({ length: 20 }, (_, i) => variedLayoutHint(i + 1, 37))
  const uniqueBodies = new Set(interior.map(h => h.slice(h.indexOf('): ') + 3)))
  assert.equal(uniqueBodies.size, 20)
  // Slides 2 and 10 (indices 1 and 9) must not collide on a 37-slide deck
  assert.notEqual(interior[0].slice(interior[0].indexOf('): ') + 3), interior[8].slice(interior[8].indexOf('): ') + 3))
  // Consecutive variation passes rotate every slide to a different archetype and enforce geometry change
  const pass0 = variedLayoutHint(1, 37, 0)
  const pass1 = variedLayoutHint(1, 37, 1)
  const pass2 = variedLayoutHint(1, 37, 2)
  assert.notEqual(pass0, pass1)
  assert.notEqual(pass1, pass2)
  assert.notEqual(pass0, pass2)
  assert.match(pass1, /MUST CHANGE GEOMETRY/)
  // Passing currentFamily skips matching archetype even on pass 0
  const avoidLeftHero = variedLayoutHint(1, 37, 0, 'left-hero-right-stack')
  assert.doesNotMatch(avoidLeftHero, /Left dark hero panel/)
  assert.match(avoidLeftHero, /currently uses a "left-hero-right-stack" layout/)
  // Classifier accurately labels real slide structures
  const leftHeroSlide = {
    id: 's2',
    elements: [
      { id: 'bg', type: 'shape', left: 0, top: 0, width: 960, height: 540, fill: '#FFFFFF' },
      { id: 'l', type: 'shape', left: 44, top: 182, width: 340, height: 312, fill: '#142D4E' },
      { id: 'r1', type: 'shape', left: 410, top: 182, width: 506, height: 145, fill: '#EFF3F8' },
      { id: 'r2', type: 'shape', left: 410, top: 349, width: 506, height: 145, fill: '#EFF3F8' },
    ],
  }
  assert.equal(describeSlideLayoutStructure(leftHeroSlide, 960, 540), 'left-hero-right-stack')
  const rowsSlide = {
    id: 's6',
    elements: [
      { id: 'r1', type: 'shape', left: 156, top: 160, width: 756, height: 92, fill: '#F0F4F9' },
      { id: 'r2', type: 'shape', left: 156, top: 270, width: 756, height: 92, fill: '#F0F4F9' },
      { id: 'r3', type: 'shape', left: 156, top: 380, width: 756, height: 92, fill: '#F0F4F9' },
    ],
  }
  assert.equal(describeSlideLayoutStructure(rowsSlide, 960, 540), 'stacked-rows')
  const twoColWithHeaders = {
    id: 's12',
    elements: [
      { id: 'c1', type: 'shape', left: 56, top: 163, width: 410, height: 329, fill: '#FFFFFF' },
      { id: 'c2', type: 'shape', left: 490, top: 163, width: 414, height: 329, fill: '#FFFFFF' },
      { id: 'h1', type: 'shape', left: 56, top: 163, width: 410, height: 72, fill: '#142D4E' },
      { id: 'h2', type: 'shape', left: 490, top: 163, width: 414, height: 72, fill: '#284E77' },
    ],
  }
  assert.equal(describeSlideLayoutStructure(twoColWithHeaders, 960, 540), 'two-columns')
  const single = variedLayoutHint(0, 1)
  assert.match(single, /Layout archetype for page 1/)
})

test('planVariedLayoutHints prevents adjacent or near-slide collisions when slides skip their current layout family', () => {
  const { planVariedLayoutHints } = loadTsModule('src/utils/deckStyleHelpers.ts')
  const makeLeftHero = (id) => ({
    id,
    elements: [
      { id: `${id}-l`, type: 'shape', left: 44, top: 182, width: 340, height: 312, fill: '#142D4E' },
      { id: `${id}-r1`, type: 'shape', left: 410, top: 182, width: 506, height: 145, fill: '#EFF3F8' },
      { id: `${id}-r2`, type: 'shape', left: 410, top: 349, width: 506, height: 145, fill: '#EFF3F8' },
    ],
  })
  const makeRows = (id) => ({
    id,
    elements: [
      { id: `${id}-1`, type: 'shape', left: 156, top: 160, width: 756, height: 92, fill: '#F0F4F9' },
      { id: `${id}-2`, type: 'shape', left: 156, top: 270, width: 756, height: 92, fill: '#F0F4F9' },
      { id: `${id}-3`, type: 'shape', left: 156, top: 380, width: 756, height: 92, fill: '#F0F4F9' },
    ],
  })
  const bodyOf = (h) => h.slice(h.indexOf('): ') + 3, h.indexOf(' Adapt cleanly'))
  // Regression case: pass 0 where page 2 is left-hero-right-stack and page 3 is stacked-rows must NOT assign both equal-columns
  const deck = [{ id: 's1', elements: [] }, makeLeftHero('s2'), makeRows('s3'), makeLeftHero('s4'), makeRows('s5')]
  const hints = planVariedLayoutHints(deck, 960, 540, 0)
  assert.notEqual(bodyOf(hints[1]), bodyOf(hints[2]))
  assert.doesNotMatch(hints[1], /Left dark hero panel/)
  // Fixed untouched reference slide reserves its current family so its neighbor does not repeat it
  const withFixed = planVariedLayoutHints([{ id: 's1', elements: [] }, makeLeftHero('s2'), makeRows('s3')], 960, 540, 0, new Set([1]))
  assert.doesNotMatch(withFixed[2], /Left dark hero panel/)
  // Across a 37-slide mixed deck, no two slides within any 18-slide window share the same archetype
  const bigDeck = [{ id: 'c', elements: [] }, ...Array.from({ length: 36 }, (_, i) => (i % 2 === 0 ? makeLeftHero(`p${i + 2}`) : makeRows(`p${i + 2}`)))]
  const bigHints = planVariedLayoutHints(bigDeck, 960, 540, 0).slice(1).map(bodyOf)
  for (let i = 0; i < bigHints.length; i++) {
    for (let j = Math.max(0, i - 17); j < i; j++) {
      assert.notEqual(bigHints[i], bigHints[j], `slides ${j + 2} and ${i + 2} collided on ${bigHints[i]}`)
    }
  }
})

test('extractDeckInsertStyle inherits shared template backdrop, card fill, and accent even when base slide has no cards', () => {
  const { extractDeckInsertStyle } = loadTsModule('src/utils/deckStyleHelpers.ts')
  const sharedBg = { id: 'bg', type: 'image', left: 0, top: 0, width: 960, height: 540, src: 'https://example.com/template-bg.png' }
  const slides = [
    { id: 's1', background: { type: 'solid', color: '#ffffff' }, elements: [{ ...sharedBg, id: 'bg1' }] },
    {
      id: 's2',
      background: { type: 'solid', color: '#ffffff' },
      elements: [
        { ...sharedBg, id: 'bg2' },
        { id: 'c1', type: 'shape', left: 60, top: 160, width: 330, height: 320, fill: 'rgb(242, 239, 219)' },
        { id: 'a1', type: 'shape', left: 80, top: 130, width: 55, height: 55, fill: '#f9974c' },
        { id: 't1', type: 'shape', left: 80, top: 200, width: 280, height: 100, fill: '', text: { defaultColor: '#222222', defaultFontName: 'Inter', content: '<p><span style="color: #222222; font-family: Inter;">Body</span></p>' } },
      ],
    },
    {
      id: 's3-no-cards',
      background: { type: 'solid', color: '#ffffff' },
      elements: [
        { ...sharedBg, id: 'bg3' },
        { id: 't3', type: 'shape', left: 60, top: 60, width: 700, height: 40, fill: '', text: { defaultColor: '#111111', content: '<p>MINI</p>' } },
      ],
    },
  ]
  const style = extractDeckInsertStyle(slides, 2, () => false, deps)
  assert.equal(style.backdrop?.src, 'https://example.com/template-bg.png')
  assert.equal(style.boxFill, 'rgb(242, 239, 219)')
  assert.equal(style.accentFill, '#f9974c')
  assert.equal(style.bodyFont, 'Inter')

  // Unique one-off full-slide photo on only one slide is NOT inherited as a template backdrop
  const uniquePhotoSlides = [
    { id: 'u1', background: { type: 'solid', color: '#ffffff' }, elements: [] },
    { id: 'u2', background: { type: 'solid', color: '#ffffff' }, elements: [{ id: 'p1', type: 'image', left: 0, top: 0, width: 960, height: 540, src: 'https://example.com/unique-photo.jpg' }] },
  ]
  const uStyle = extractDeckInsertStyle(uniquePhotoSlides, 1, () => false, deps)
  assert.equal(uStyle.backdrop, null)
})

test('applyCopiedPageStyle recolors small decorative accent stripes alongside card fills and backdrop', () => {
  const { applyCopiedPageStyle } = loadTsModule('src/utils/deckStyleHelpers.ts')
  const src = {
    id: 'src',
    background: { type: 'solid', color: '#ffffff' },
    elements: [
      { id: 'bg', type: 'image', left: 0, top: 0, width: 960, height: 540, src: 'https://example.com/bg.png' },
      { id: 'card', type: 'shape', left: 100, top: 170, width: 330, height: 350, fill: 'rgb(242, 239, 219)' },
      { id: 'badge', type: 'shape', left: 130, top: 140, width: 55, height: 55, fill: '#f9974c' },
      { id: 'title', type: 'shape', left: 50, top: 60, width: 700, height: 36, fill: '', text: { defaultColor: '#222222', defaultFontName: 'Inter', content: '<p><span style="color: #222222;">Title</span></p>' } },
    ],
  }
  const target = {
    id: 'dst',
    background: { type: 'solid', color: '#ffffff' },
    elements: [
      { id: 't-title', type: 'shape', left: 60, top: 60, width: 700, height: 40, fill: '', text: { defaultColor: '#000000', content: '<p>MINI</p>' } },
      { id: 't-card', type: 'shape', left: 57, top: 123, width: 412, height: 160, fill: '#f4f5f8' },
      { id: 't-stripe', type: 'shape', left: 57, top: 123, width: 5.76, height: 160, fill: '#4472C4' },
      { id: 't-body', type: 'text', left: 76, top: 134, width: 379, height: 140, defaultColor: '#000000', content: '<p><span style="color: #4472C4;"><strong>Module A</strong></span></p>' },
    ],
  }
  const res = applyCopiedPageStyle(src, target, deps)
  assert.equal(res.elements.some(e => e.type === 'image' && e.src === 'https://example.com/bg.png'), true)
  assert.equal(res.elements.find(e => e.id === 't-card')?.fill, 'rgb(242, 239, 219)')
  assert.equal(res.elements.find(e => e.id === 't-stripe')?.fill, '#f9974c')
  assert.doesNotMatch(res.elements.find(e => e.id === 't-body')?.content || '', /#4472C4/i)
})

test('pickAddPageLayoutSource avoids cloning adjacent slides and photo-heavy templates while respecting explicit choices', () => {
  const { pickAddPageLayoutSource } = loadTsModule('src/utils/deckStyleHelpers.ts')
  const layoutDeps = {
    width: 960,
    height: 540,
    isFlat: (sl) => !!sl._flat,
    isBackdrop: deps.isBackdrop,
    elText: deps.elText,
  }
  const cover = {
    id: 's1',
    elements: [
      { id: 'c-bg', type: 'shape', left: 148, top: 175, width: 700, height: 200, fill: '#1E293B' },
      { id: 'c-t', type: 'shape', left: 155, top: 203, width: 711, height: 123, fill: '', text: { content: '<p>Cover Title</p>' } },
    ],
  }
  const splitImg = {
    id: 's2',
    elements: [
      { id: 's2-t', type: 'shape', left: 76, top: 65, width: 727, height: 69, fill: '', text: { content: '<p>Split slide</p>' } },
      { id: 's2-b1', type: 'shape', left: 548, top: 145, width: 319, height: 119, fill: '', text: { content: '<p>Item 1</p>' } },
      { id: 's2-b2', type: 'shape', left: 548, top: 269, width: 319, height: 115, fill: '', text: { content: '<p>Item 2</p>' } },
      { id: 's2-i', type: 'image', left: 37, top: 142, width: 326, height: 326, src: 'https://example.com/a.jpg' },
    ],
  }
  const threeCols = {
    id: 's3',
    elements: [
      { id: 's3-c1', type: 'shape', left: 50, top: 185, width: 260, height: 355, fill: '#1E293B' },
      { id: 's3-c2', type: 'shape', left: 350, top: 185, width: 260, height: 355, fill: '#1E293B' },
      { id: 's3-c3', type: 'shape', left: 650, top: 185, width: 260, height: 355, fill: '#1E293B' },
      { id: 's3-t', type: 'shape', left: 71, top: 75, width: 727, height: 76, fill: '', text: { content: '<p>Columns</p>' } },
      { id: 's3-b1', type: 'shape', left: 57, top: 309, width: 245, height: 151, fill: '', text: { content: '<p>Col 1</p>' } },
      { id: 's3-b2', type: 'shape', left: 357, top: 309, width: 245, height: 169, fill: '', text: { content: '<p>Col 2</p>' } },
    ],
  }
  const rowsWithThreePics = {
    id: 's4',
    elements: [
      { id: 's4-r1', type: 'shape', left: 30, top: 122, width: 540, height: 119, fill: '#1E293B' },
      { id: 's4-r2', type: 'shape', left: 30, top: 254, width: 540, height: 119, fill: '#1E293B' },
      { id: 's4-r3', type: 'shape', left: 30, top: 386, width: 540, height: 119, fill: '#1E293B' },
      { id: 's4-t', type: 'shape', left: 30, top: 24, width: 540, height: 76, fill: '', text: { content: '<p>Comparison</p>' } },
      { id: 's4-b1', type: 'shape', left: 46, top: 183, width: 508, height: 65, fill: '', text: { content: '<p>Row 1</p>' } },
      { id: 's4-i1', type: 'image', left: 600, top: 133, width: 160, height: 120, src: 'https://example.com/1.jpg' },
      { id: 's4-i2', type: 'image', left: 600, top: 264, width: 160, height: 108, src: 'https://example.com/2.jpg' },
      { id: 's4-i3', type: 'image', left: 592, top: 386, width: 160, height: 94, src: 'https://example.com/3.jpg' },
    ],
  }
  const deck = [cover, splitImg, threeCols, rowsWithThreePics]

  // Appending after s4 with layout_from=s4 (unnamed): picks s3 (non-adjacent, 0 content images) instead of cloning s4
  assert.equal(pickAddPageLayoutSource(deck, 4, 3, false, layoutDeps)?.id, 's3')

  // Inserting between s3 and s4: avoids both s3 and s4, picking s2
  assert.equal(pickAddPageLayoutSource(deck, 3, 3, false, layoutDeps)?.id, 's2')
  assert.equal(pickAddPageLayoutSource(deck, 3, 2, false, layoutDeps)?.id, 's2')

  // Multi-slide batch after s4: second page receives prevOverride=s3 and rotates away from s3 to s2
  assert.equal(pickAddPageLayoutSource(deck, 4, 3, false, layoutDeps, threeCols)?.id, 's2')

  // Explicit layoutNamed=true respects the requested slide even when adjacent
  assert.equal(pickAddPageLayoutSource(deck, 4, 3, true, layoutDeps)?.id, 's4')

  // Thank-you slide at the end copying cover (non-adjacent): keeps cover even when layoutNamed=false
  assert.equal(pickAddPageLayoutSource(deck, 4, 0, false, layoutDeps)?.id, 's1')

  // Two-slide deck (cover + 1 content slide): falls back to the content slide rather than degrading to cover
  assert.equal(pickAddPageLayoutSource([cover, threeCols], 2, 1, false, layoutDeps)?.id, 's3')

  // Duplicate geometry check: non-adjacent slide with identical layout to neighbor is skipped in favor of distinct layout
  const rowsClone = { ...rowsWithThreePics, id: 's2-dup' }
  assert.equal(pickAddPageLayoutSource([cover, rowsClone, threeCols, rowsWithThreePics], 4, 1, false, layoutDeps)?.id, 's3')

  // Multi-slide batch between A and B on [cover, A, B]: only the final page checks the right neighbor B -> alternates [B, A]
  const threeDeck = [cover, splitImg, threeCols]
  const firstInBatch = pickAddPageLayoutSource(threeDeck, 2, 1, false, layoutDeps, undefined, false)
  const secondInBatch = pickAddPageLayoutSource(threeDeck, 2, 1, false, layoutDeps, firstInBatch, true)
  assert.equal(firstInBatch?.id, 's3')
  assert.equal(secondInBatch?.id, 's2')
})

test('mergePatchChanges merges duplicate element ids instead of clobbering earlier fields', () => {
  const { mergePatchChanges } = loadTsModule('src/utils/deckStyleHelpers.ts')
  const merged = mergePatchChanges([
    { id: 'g3ffAS3yQ3', content: '<p><span style="font-size: 12px;">Text</span></p>', lineHeight: 1.35 },
    { id: 'g3ffAS3yQ3', height: 95, top: 215 },
    { id: 'box2', text: { content: '<p>Hi</p>', defaultColor: '#111' } },
    { id: 'box2', text: { align: 'top' }, width: 260 },
    { id: 'box3', content: '<p>Old flat</p>' },
    { id: 'box3', text: { content: '<p>New nested</p>' } },
    { id: 'box4', text: { content: '<p>Old nested</p>', align: 'top' } },
    { id: 'box4', content: '<p>New flat</p>' },
  ])
  assert.equal(merged.g3ffAS3yQ3.content, '<p><span style="font-size: 12px;">Text</span></p>')
  assert.equal(merged.g3ffAS3yQ3.lineHeight, 1.35)
  assert.equal(merged.g3ffAS3yQ3.height, 95)
  assert.equal(merged.g3ffAS3yQ3.top, 215)
  assert.deepEqual(merged.box2.text, { content: '<p>Hi</p>', defaultColor: '#111', align: 'top' })
  assert.equal(merged.box2.width, 260)
  assert.equal(merged.box3.content, undefined)
  assert.equal(merged.box3.text.content, '<p>New nested</p>')
  assert.equal(merged.box4.content, '<p>New flat</p>')
  assert.deepEqual(merged.box4.text, { align: 'top' })
})

test('findBandTextCollisions detects text boxes spilling onto a colored bottom band while ignoring containing panels', () => {
  const { findBandTextCollisions } = loadTsModule('src/utils/deckStyleHelpers.ts')
  const elements = [
    { id: 'pinkBand', type: 'shape', left: 0, top: 340, width: 960, height: 200, fill: 'rgb(217, 138, 168)', text: { content: '' } },
    { id: 'invisibleBand', type: 'shape', left: 0, top: 260, width: 960, height: 80, fill: '#ffffff00', text: { content: '' } },
    { id: 'zeroOpacityBand', type: 'shape', left: 0, top: 260, width: 960, height: 80, fill: '#ff0000', opacity: 0, text: { content: '' } },
    { id: 'cardPanel', type: 'shape', left: 50, top: 80, width: 260, height: 120, fill: '#E2E8F0', text: { content: '' } },
    { id: 'cardText', type: 'shape', left: 62, top: 96, width: 236, height: 80, fill: '', text: { content: '<p>Inside card</p>', align: 'top' } },
    { id: 'col1', type: 'shape', left: 55, top: 230, width: 232, height: 105, fill: '', text: { content: '<p>Col 1 body</p>', align: 'top' } },
    { id: 'col2', type: 'shape', left: 355, top: 241, width: 232, height: 105, fill: '', text: { content: '<p>Col 2 body spilling</p>', align: 'top' } },
    { id: 'col3', type: 'shape', left: 655, top: 230, width: 232, height: 105, fill: '', text: { content: '<p>Col 3 body spilling</p>', align: 'top' } },
    { id: 'cjkShort', type: 'shape', left: 655, top: 318, width: 120, height: 30, fill: '', text: { content: '<p>总结</p>', align: 'top' } },
  ]
  const measured = new Map([
    ['col1', 100],
    ['col2', 135],
    ['col3', 124],
    ['cjkShort', 30],
  ])
  const hits = findBandTextCollisions(elements, 960, 540, measured, deps.elText)
  assert.deepEqual(hits.map(h => h.elId), ['col2', 'col3', 'cjkShort'])
  assert.equal(hits[0].bandId, 'pinkBand')
  assert.equal(hits[0].bandTop, 340)
  assert.equal(hits[0].textBottom, 376)
  assert.equal(hits[0].maxBottom, 332)
  assert.equal(hits[1].textBottom, 354)
})

test('maxClearBoxWidth expands up to neighboring column minus gap while ignoring large background bands', () => {
  const { maxClearBoxWidth } = loadTsModule('src/utils/deckStyleHelpers.ts')
  const elements = [
    { id: 'pinkBand', type: 'shape', left: 0, top: 340, width: 960, height: 200, fill: 'rgb(217, 138, 168)', text: { content: '' } },
    { id: 'col1', type: 'shape', left: 55, top: 230, width: 232, height: 105, fill: '', text: { content: '<p>Col 1</p>' } },
    { id: 'col2', type: 'shape', left: 355, top: 241, width: 232, height: 105, fill: '', text: { content: '<p>Col 2</p>' } },
    { id: 'col3', type: 'shape', left: 655, top: 230, width: 232, height: 105, fill: '', text: { content: '<p>Col 3</p>' } },
  ]
  assert.equal(maxClearBoxWidth(elements[1], elements, 960, 540, deps.elText), 284)
  assert.equal(maxClearBoxWidth(elements[2], elements, 960, 540, deps.elText), 284)
  assert.equal(maxClearBoxWidth(elements[3], elements, 960, 540, deps.elText), 289)
  // Already overlapping neighbor by 10px: must NOT widen across neighbor
  const overlapping = [
    { id: 'a', type: 'shape', left: 50, top: 200, width: 260, height: 100, fill: '', text: { content: '<p>A</p>' } },
    { id: 'b', type: 'shape', left: 300, top: 200, width: 200, height: 100, fill: '', text: { content: '<p>B</p>' } },
  ]
  assert.equal(maxClearBoxWidth(overlapping[0], overlapping, 960, 540, deps.elText), 260)
})

test('filterActuallyChangedPages drops slides whose live state matches pre-step snapshot', () => {
  const { filterActuallyChangedPages } = loadTsModule('src/utils/deckStyleHelpers.ts')
  const s1 = { id: 's1', elements: [] }
  const s2 = { id: 's2', elements: [] }
  const s3Before = { id: 's3', elements: [] }
  const s4Before = { id: 's4', elements: [] }
  const s3After = { id: 's3', elements: [{ id: 't3', type: 'text', content: '<p>Rewritten</p>' }] }
  const s4After = { id: 's4', elements: [{ id: 't4', type: 'text', content: '<p>Rewritten</p>' }] }
  const pre = new Map([
    ['s1', JSON.stringify(s1)],
    ['s2', JSON.stringify(s2)],
    ['s3', JSON.stringify(s3Before)],
    ['s4', JSON.stringify(s4Before)],
  ])
  const res = filterActuallyChangedPages(['s1', 's2', 's3', 's4'], pre, [s1, s2, s3After, s4After], [], [], new Set())
  assert.deepEqual(res.updatedPages, [3, 4])
  assert.deepEqual(res.changedThisStepPages, [3, 4])
  assert.deepEqual(res.droppedPages, [1, 2])
  // Slide edited in an earlier step and mutated AGAIN in this step still counts in changedThisStepPages
  const resRepeat = filterActuallyChangedPages(['s1', 's3'], pre, [s1, s2, s3After, s4After], [], [], new Set(['s1', 's3']))
  assert.deepEqual(resRepeat.updatedPages, [1, 3])
  assert.deepEqual(resRepeat.changedThisStepPages, [3])
})
