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

test('variedLayoutHint gives page 1 a cover directive and assigns 8 distinct archetypes to adjacent interior slides', () => {
  const { variedLayoutHint } = loadTsModule('src/utils/deckStyleHelpers.ts')
  const cover = variedLayoutHint(0, 10)
  assert.match(cover, /cover slide/i)
  const interior = Array.from({ length: 8 }, (_, i) => variedLayoutHint(i + 1, 10))
  const uniqueBodies = new Set(interior.map(h => h.slice(h.indexOf('): ') + 3)))
  assert.equal(uniqueBodies.size, 8)
  for (let i = 1; i < interior.length; i++) {
    assert.notEqual(interior[i], interior[i - 1])
  }
  const single = variedLayoutHint(0, 1)
  assert.match(single, /Layout archetype for page 1/)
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
