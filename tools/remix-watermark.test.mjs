import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import ts from 'typescript'

const root = fileURLToPath(new URL('../', import.meta.url))
const nodeRequire = createRequire(import.meta.url)

function loadTsModule(relPath, mocks = {}) {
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
    if (spec in mocks) return mocks[spec]
    if (spec.startsWith('@/')) {
      const target = `src/${spec.slice(2)}`
      return loadTsModule(target.endsWith('.ts') ? target : `${target}.ts`, mocks)
    }
    if (spec.startsWith('./') || spec.startsWith('../')) {
      const resolved = path.relative(root, path.resolve(path.dirname(fullPath), spec))
      return loadTsModule(resolved.endsWith('.ts') ? resolved : `${resolved}.ts`, mocks)
    }
    return nodeRequire(spec)
  }
  const fn = new Function('exports', 'require', 'module', '__filename', '__dirname', outputText)
  fn(mod.exports, customRequire, mod, fullPath, path.dirname(fullPath))
  return mod.exports
}

test('extractSlideOutline and reflowSlideToLayout keep Created using ChatSlide watermark out of slide bullets', () => {
  const { extractSlideOutline, reflowSlideToLayout } = loadTsModule('src/configs/layouts.ts')
  const slide = {
    id: 'slide-1',
    elements: [
      {
        id: 't1',
        type: 'text',
        left: 60,
        top: 40,
        width: 880,
        height: 60,
        rotate: 0,
        textType: 'title',
        content: '<p><span style="font-size: 32px;">Quarterly Growth</span></p>',
      },
      {
        id: 'b1',
        type: 'text',
        left: 60,
        top: 140,
        width: 880,
        height: 220,
        rotate: 0,
        textType: 'content',
        content: '<p><span style="font-size: 18px;">• Revenue rose 28% YoY</span></p><p><span style="font-size: 18px;">• Enterprise seats doubled</span></p>',
      },
      {
        id: 'wm1',
        type: 'text',
        left: 720,
        top: 520,
        width: 240,
        height: 24,
        rotate: 0,
        content: '<p><span style="font-size: 10px;">Created using ChatSlide</span></p>',
      },
    ],
  }

  const outline = extractSlideOutline(slide)
  assert.equal(outline.title, 'Quarterly Growth')
  assert.equal(outline.items.length, 2)
  assert.ok(
    outline.items.every(item => !`${item.heading} ${item.body}`.toLowerCase().includes('created using chatslide')),
    'watermark must never be extracted as a content item',
  )
  assert.equal(outline.watermarks?.length, 1)

  const theme = {
    themeColors: ['#8b5cf6', '#f97316', '#10b981', '#0ea5e9', '#ec4899', '#eab308'],
    fontColor: '#1e293b',
    fontName: 'Inter',
    backgroundColor: '#ffffff',
    shadow: { h: 0, v: 0, blur: 0, color: '#000000' },
    outline: { width: 1, color: '#e2e8f0', style: 'solid' },
  }
  const remixed = reflowSlideToLayout(slide, 'title-content', theme)
  const contentTexts = remixed.elements
    .filter(el => el.type === 'text' && el.textType !== 'footer')
    .map(el => el.content)
    .join('\n')
  assert.ok(!contentTexts.toLowerCase().includes('created using chatslide'), 'remixed bullets must not contain watermark')
  const footerElements = remixed.elements.filter(el => el.type === 'text' && el.textType === 'footer')
  assert.equal(footerElements.length, 1, 'original watermark stays as a footer element')
})

test('extractSlideOutline catches spaced/localized watermarks without stripping real body text, citations, or 4:3 captions', () => {
  const { extractSlideOutline } = loadTsModule('src/configs/layouts.ts')
  const slide = {
    id: 'slide-2',
    elements: [
      {
        id: 't1',
        type: 'text',
        left: 60,
        top: 40,
        width: 880,
        height: 60,
        rotate: 0,
        textType: 'title',
        content: '<p><span style="font-size: 30px;">How Decks Are Created with ChatSlide</span></p>',
      },
      {
        id: 'b1',
        type: 'text',
        left: 60,
        top: 140,
        width: 880,
        height: 220,
        rotate: 0,
        textType: 'content',
        content: '<p><span style="font-size: 18px;">• Drafted from notes</span></p><p><span style="font-size: 18px;">• Exported cleanly</span></p><p><span style="font-size: 18px;">• Created with ChatSlide workflow</span></p>',
      },
      {
        id: 'cap1',
        type: 'text',
        left: 60,
        top: 500,
        width: 400,
        height: 24,
        rotate: 0,
        content: '<p><span style="font-size: 11px;">Q3 caption inside 4:3 canvas</span></p>',
      },
      {
        id: 'ref1',
        type: 'text',
        left: 60,
        top: 690,
        width: 500,
        height: 22,
        rotate: 0,
        content: '<p><span style="font-size: 10px;">Source: Internal Benchmark 2026</span></p>',
      },
      {
        id: 'wm-zh',
        type: 'text',
        left: 720,
        top: 700,
        width: 240,
        height: 24,
        rotate: 0,
        content: '<p><span style="font-size: 14px;">使用 ChatSlide 创建</span></p>',
      },
    ],
  }

  const outline = extractSlideOutline(slide, { viewportHeight: 750 })
  assert.equal(outline.title, 'How Decks Are Created with ChatSlide')
  assert.ok(outline.items.some(i => i.heading.includes('Q3 caption inside 4:3 canvas')), '4:3 mid-slide caption stays in content')
  assert.ok(outline.items.some(i => i.heading.includes('Created with ChatSlide workflow')), 'multi-line body block stays in content')
  assert.equal(outline.references?.length, 1, 'bottom-edge Source line stays in references')
  assert.equal(outline.watermarks?.length, 1, 'spaced Chinese watermark is captured')
})
