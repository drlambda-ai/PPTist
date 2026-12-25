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

test('extractSlideOutline and reflowSlideToLayout preserve cover author bylines like Created by Theo Marlow without turning them into bullets', () => {
  const { extractSlideOutline, reflowSlideToLayout } = loadTsModule('src/configs/layouts.ts')
  const slide = {
    id: 'cover-1',
    elements: [
      {
        id: 'title-1',
        type: 'text',
        left: 72,
        top: 120,
        width: 820,
        height: 90,
        rotate: 0,
        content: '<p><span style="font-size: 40px;">Mastering the Art of Paper Planes</span></p>',
      },
      {
        id: 'byline-1',
        type: 'text',
        left: 72,
        top: 430,
        width: 420,
        height: 36,
        rotate: 0,
        content: '<p><span style="font-size: 16px;">Created by Theo Marlow</span></p>',
      },
      {
        id: 'fact-1',
        type: 'text',
        left: 72,
        top: 260,
        width: 780,
        height: 44,
        rotate: 0,
        content: '<p><span style="font-size: 18px;">Created by Ken Blackburn in 1998 for endurance flight.</span></p>',
      },
    ],
  }

  const outline = extractSlideOutline(slide, { viewportHeight: 562.5 })
  assert.equal(outline.title, 'Mastering the Art of Paper Planes')
  assert.equal(outline.watermarks?.length, 1, 'author byline is kept as attribution/watermark')
  assert.ok(
    outline.items.every(item => !`${item.heading} ${item.body}`.toLowerCase().includes('theo marlow')),
    'author byline must not become a bullet item',
  )
  assert.ok(
    outline.items.some(item => `${item.heading} ${item.body}`.includes('Ken Blackburn')),
    'real historical sentence starting with Created by stays in slide content',
  )

  const theme = {
    themeColors: ['#8b5cf6', '#f97316', '#10b981', '#0ea5e9', '#ec4899', '#eab308'],
    fontColor: '#1e293b',
    fontName: 'Inter',
    backgroundColor: '#ffffff',
    shadow: { h: 0, v: 0, blur: 0, color: '#000000' },
    outline: { width: 1, color: '#e2e8f0', style: 'solid' },
  }
  const remixed = reflowSlideToLayout(slide, 'title-content', theme)
  const bodyTexts = remixed.elements
    .filter(el => el.type === 'text' && el.textType !== 'footer')
    .map(el => el.content)
    .join('\n')
  assert.ok(!bodyTexts.includes('Theo Marlow'), 'remixed body must not turn byline into a bullet')
  const footers = remixed.elements.filter(el => el.type === 'text' && el.textType === 'footer')
  assert.equal(footers.length, 1)
  assert.ok(footers[0].content.includes('Created by Theo Marlow'))
})

test('extractSlideOutline does not treat CJK status labels or upper-slide shape cards as author bylines', () => {
  const { extractSlideOutline } = loadTsModule('src/configs/layouts.ts')
  const slide = {
    id: 'content-cjk',
    elements: [
      {
        id: 't1',
        type: 'text',
        left: 60,
        top: 40,
        width: 800,
        height: 60,
        rotate: 0,
        content: '<p><span style="font-size: 32px;">Workflow Status</span></p>',
      },
      {
        id: 'c1',
        type: 'text',
        left: 60,
        top: 340,
        width: 240,
        height: 36,
        rotate: 0,
        content: '<p><span style="font-size: 16px;">订单创建</span></p>',
      },
      {
        id: 'c2',
        type: 'shape',
        left: 360,
        top: 340,
        width: 260,
        height: 60,
        rotate: 0,
        fill: '#f1f5f9',
        text: {
          content: '<p><span style="font-size: 16px;">Created by local artisans</span></p>',
        },
      },
      {
        id: 'c3',
        type: 'text',
        left: 60,
        top: 150,
        width: 300,
        height: 36,
        rotate: 0,
        content: '<p><span style="font-size: 16px;">Created by design team</span></p>',
      },
    ],
  }

  const outline = extractSlideOutline(slide, { viewportHeight: 562.5 })
  assert.equal(outline.watermarks?.length ?? 0, 0, 'CJK status label, shape card, and upper-slide text stay content')
  assert.ok(outline.items.some(i => i.heading.includes('订单创建')))
  assert.ok(outline.items.some(i => i.heading.includes('Created by local artisans')))
  assert.ok(outline.items.some(i => i.heading.includes('Created by design team')))
})

test('extractSlideOutline and reflowSlideToLayout preserve PPTX-imported borderless transparent shape bylines (Paper Planes cover)', () => {
  const { extractSlideOutline, reflowSlideToLayout } = loadTsModule('src/configs/layouts.ts')
  const slide = {
    id: 'wz8feEZ7zO',
    elements: [
      {
        id: 'z1V258stWs',
        type: 'shape',
        left: 200,
        top: 170,
        width: 700,
        height: 200,
        rotate: 0,
        fill: '',
        outline: { color: '#000000', width: 0, style: 'solid' },
        text: {
          content: '<p style="text-align: left;"><span style="color: #0F172A;font-size: 58px;font-family: Inter;font-weight: bold;">Mastering Paper Plane Design and Flight Mechanics</span></p>',
        },
      },
      {
        id: 'ObKi4X7Ry5',
        type: 'shape',
        left: 690,
        top: 420,
        width: 231.8,
        height: 28.2,
        rotate: 0,
        fill: '',
        outline: { color: '#000000', width: 0, style: 'solid' },
        text: {
          content: '<p style="text-align: left;"><span style="color: #475569;font-size: 16px;font-family: Inter;">Created by Theo Marlow</span></p>',
        },
      },
    ],
  }

  const outline = extractSlideOutline(slide, { viewportHeight: 562.5 })
  assert.equal(outline.title, 'Mastering Paper Plane Design and Flight Mechanics')
  assert.equal(outline.watermarks?.length, 1, 'borderless transparent shape byline is preserved as attribution')
  assert.equal(outline.items.length, 0, 'byline must not become a slide content item')

  const theme = {
    themeColors: ['#8b5cf6', '#f97316', '#10b981', '#0ea5e9', '#ec4899', '#eab308'],
    fontColor: '#1e293b',
    fontName: 'Inter',
    backgroundColor: '#ffffff',
    shadow: { h: 0, v: 0, blur: 0, color: '#000000' },
    outline: { width: 1, color: '#e2e8f0', style: 'solid' },
  }
  const remixed = reflowSlideToLayout(slide, 'title-content', theme)
  const nonFooterTexts = remixed.elements
    .filter(el => (el.type === 'text' && el.textType !== 'footer') || (el.type === 'shape' && el.text?.type !== 'footer' && el.text?.content))
    .map(el => el.type === 'text' ? el.content : el.text.content)
    .join('\n')
  assert.ok(!nonFooterTexts.includes('Theo Marlow'), 'remixed body must not turn PPTX shape byline into a bullet')
  const footerShapes = remixed.elements.filter(el => el.type === 'shape' && el.text?.type === 'footer')
  assert.equal(footerShapes.length, 1)
  assert.ok(footerShapes[0].text.content.includes('Created by Theo Marlow'))
  assert.ok(footerShapes[0].top >= 510, 'mid-lower cover byline moves into bottom footer margin to avoid card overlap')

  // Uncached second-pass remix stays idempotent (still 1 watermark, 0 content items)
  const secondOutline = extractSlideOutline(remixed, { viewportHeight: 562.5 })
  assert.equal(secondOutline.watermarks?.length, 1)
  assert.ok(
    secondOutline.items.every(item => !`${item.heading} ${item.body}`.includes('Theo Marlow')),
    'second-pass remix never turns preserved footer shape into content',
  )
})

test('isPlainTextBoxElement handles none/transparent colors, rejects styled text/shape cards, strips groupId, and fixes dark-cover contrast', () => {
  const { extractSlideOutline, reflowSlideToLayout } = loadTsModule('src/configs/layouts.ts')
  const slide = {
    id: 'edge-cards',
    elements: [
      {
        id: 't1',
        type: 'text',
        left: 60,
        top: 40,
        width: 800,
        height: 60,
        rotate: 0,
        content: '<p><span style="font-size: 32px;">Design Showcase</span></p>',
      },
      {
        id: 'byline-none',
        type: 'shape',
        left: 650,
        top: 410,
        width: 240,
        height: 30,
        rotate: 0,
        groupId: 'orphan-group-1',
        fill: 'none',
        outline: { color: 'none', width: 1, style: 'solid' },
        text: {
          defaultColor: '#ffffff',
          content: '<p><span style="color: #ffffff;font-size: 16px;">Created by Theo Marlow</span></p>',
        },
      },
      {
        id: 'card-text-filled',
        type: 'text',
        left: 60,
        top: 340,
        width: 260,
        height: 44,
        rotate: 0,
        fill: '#f1f5f9',
        content: '<p><span style="font-size: 16px;">Created by local artisans</span></p>',
      },
      {
        id: 'card-shape-outlined',
        type: 'shape',
        left: 340,
        top: 340,
        width: 260,
        height: 44,
        rotate: 0,
        fill: '',
        outline: { width: 1, style: 'solid' },
        text: {
          content: '<p><span style="font-size: 16px;">Prepared by design ops</span></p>',
        },
      },
      {
        id: 'card-shape-gradient',
        type: 'shape',
        left: 60,
        top: 400,
        width: 260,
        height: 44,
        rotate: 0,
        fill: '',
        gradient: { type: 'linear', colors: [{ pos: 0, color: '#e2e8f0' }, { pos: 100, color: '#cbd5e1' }], rotate: 0 },
        text: {
          content: '<p><span style="font-size: 16px;">Authored by studio lead</span></p>',
        },
      },
    ],
  }

  const outline = extractSlideOutline(slide, { viewportHeight: 562.5 })
  assert.equal(outline.watermarks?.length, 1, 'only fill=none + outline=none byline is extracted as watermark')
  assert.ok(outline.items.some(i => i.heading.includes('Created by local artisans')), 'filled text card stays content')
  assert.ok(outline.items.some(i => i.heading.includes('Prepared by design ops')), 'outlined shape card stays content')
  assert.ok(outline.items.some(i => i.heading.includes('Authored by studio lead')), 'gradient shape card stays content')

  const lightTheme = {
    themeColors: ['#8b5cf6', '#f97316', '#10b981', '#0ea5e9', '#ec4899', '#eab308'],
    fontColor: '#1e293b',
    fontName: 'Inter',
    backgroundColor: '#ffffff',
    shadow: { h: 0, v: 0, blur: 0, color: '#000000' },
    outline: { width: 1, color: '#e2e8f0', style: 'solid' },
  }
  const remixed = reflowSlideToLayout(slide, 'title-content', lightTheme)
  const footer = remixed.elements.find(el => el.type === 'shape' && el.text?.type === 'footer')
  assert.ok(footer, 'byline preserved as footer')
  assert.equal(footer.groupId, undefined, 'orphaned groupId is removed on preserved watermark')
  assert.ok(footer.top >= 510, 'preserved byline moved out of card band into footer margin')
  assert.ok(!footer.text.content.toLowerCase().includes('#ffffff'), 'white text on light remixed background gets contrast-safe color')
})

test('remixing a cover slide keeps title, subtitle, and byline without injecting generic placeholder bullets', () => {
  const { extractSlideOutline, getRemixLayoutIds, reflowSlideToLayout } = loadTsModule('src/configs/layouts.ts')
  const theme = {
    themeColors: ['#8b5cf6', '#f97316', '#10b981', '#0ea5e9', '#ec4899', '#eab308'],
    fontColor: '#1e293b',
    fontName: 'Inter',
    backgroundColor: '#ffffff',
    shadow: { h: 0, v: 0, blur: 0, color: '#000000' },
    outline: { width: 1, color: '#e2e8f0', style: 'solid' },
  }
  const placeholderSnippets = [
    'Add your first key point here',
    'Support with concise evidence or details',
    'Highlight the main takeaway for your audience',
  ]

  const textOnlyCover = {
    id: 'cover-seed-swap',
    type: 'cover',
    elements: [
      {
        id: 'title-1',
        type: 'text',
        left: 100,
        top: 180,
        width: 800,
        height: 110,
        rotate: 0,
        textType: 'title',
        content: '<p><span style="font-size: 44px;">ChatSlide QA: Library Seed Swap</span></p>',
      },
      {
        id: 'subtitle-1',
        type: 'text',
        left: 140,
        top: 310,
        width: 720,
        height: 52,
        rotate: 0,
        textType: 'subtitle',
        content: '<p><span style="font-size: 20px;">Volunteer Quick-Start Guide</span></p>',
      },
      {
        id: 'byline-1',
        type: 'text',
        left: 650,
        top: 430,
        width: 260,
        height: 32,
        rotate: 0,
        content: '<p><span style="font-size: 16px;">Created by Theo Marlow</span></p>',
      },
    ],
  }

  const outline = extractSlideOutline(textOnlyCover, { viewportHeight: 562.5 })
  assert.equal(outline.items.length, 0)
  const coverLayouts = getRemixLayoutIds(outline)
  assert.ok(coverLayouts.includes('title-content'))
  assert.ok(coverLayouts.includes('title-cover'))
  assert.ok(!coverLayouts.includes('three-cards'), 'cover remix cycle excludes multi-card boilerplate layouts')

  for (const layoutId of [...coverLayouts, 'visual-left', 'visual-right']) {
    const remixed = reflowSlideToLayout(textOnlyCover, layoutId, theme, 1000, 0.5625, { outline })
    const allText = remixed.elements
      .map(el => (el.type === 'text' ? el.content : el.type === 'shape' ? el.text?.content || '' : ''))
      .join('\n')
    assert.ok(allText.includes('ChatSlide QA: Library Seed Swap'), `${layoutId} keeps cover title`)
    assert.ok(allText.includes('Volunteer Quick-Start Guide'), `${layoutId} keeps cover subtitle`)
    assert.ok(allText.includes('Created by Theo Marlow'), `${layoutId} preserves cover byline`)
    for (const placeholder of placeholderSnippets) {
      assert.ok(!allText.includes(placeholder), `${layoutId} must not add placeholder bullet: ${placeholder}`)
    }
    const reExtracted = extractSlideOutline(remixed, { viewportHeight: 562.5 })
    assert.equal(reExtracted.title, 'ChatSlide QA: Library Seed Swap', `${layoutId} re-extracts title`)
    assert.equal(reExtracted.items.length, 0, `${layoutId} re-extracts zero fake items`)
    assert.equal(reExtracted.watermarks?.length, 1, `${layoutId} keeps byline as watermark`)
  }

  const coverWithImage = {
    ...textOnlyCover,
    id: 'cover-with-img',
    elements: [
      ...textOnlyCover.elements,
      {
        id: 'img-1',
        type: 'image',
        left: 560,
        top: 100,
        width: 360,
        height: 300,
        rotate: 0,
        src: 'https://example.com/seeds.jpg',
        fixedRatio: true,
      },
    ],
  }
  const imgOutline = extractSlideOutline(coverWithImage, { viewportHeight: 562.5 })
  const imgLayouts = getRemixLayoutIds(imgOutline)
  assert.ok(imgLayouts.includes('visual-left') && imgLayouts.includes('visual-right'))
  for (const layoutId of imgLayouts) {
    const remixed = reflowSlideToLayout(coverWithImage, layoutId, theme, 1000, 0.5625, { outline: imgOutline })
    const allText = remixed.elements
      .map(el => (el.type === 'text' ? el.content : el.type === 'shape' ? el.text?.content || '' : ''))
      .join('\n')
    for (const placeholder of placeholderSnippets) {
      assert.ok(!allText.includes(placeholder), `${layoutId} (with image) must not add placeholder bullet`)
    }
    assert.ok(remixed.elements.some(el => el.type === 'image' && el.src === 'https://example.com/seeds.jpg'), `${layoutId} keeps cover image`)
    assert.equal(remixed.type, 'cover', `${layoutId} preserves original cover slide type`)
    const reExtracted = extractSlideOutline(remixed, { viewportHeight: 562.5 })
    assert.equal(reExtracted.items.length, 0, `${layoutId} (with image) re-extracts zero fake items`)
    assert.equal(reExtracted.imageSrc, 'https://example.com/seeds.jpg', `${layoutId} re-extracts cover image`)
  }
  assert.ok(imgLayouts.includes('closing'), 'image cover cycle includes closing layout')

  // Template-style cover where subtitle uses textType: 'content' + eyebrow text
  const templateCover = {
    id: 'tpl-cover',
    type: 'cover',
    elements: [
      { id: 'eyebrow', type: 'text', left: 80, top: 138, width: 240, height: 30, rotate: 0, content: '<p><span style="font-size: 14px;">COMMUNITY</span></p>' },
      { id: 't1', type: 'text', left: 80, top: 182, width: 800, height: 90, rotate: 0, textType: 'title', content: '<p><span style="font-size: 44px;">Library Seed Swap</span></p>' },
      { id: 'sub', type: 'text', left: 80, top: 306, width: 760, height: 54, rotate: 0, textType: 'content', content: '<p><span style="font-size: 18px;">A plain-English guide for first-time volunteers</span></p>' },
      { id: 'src', type: 'text', left: 80, top: 520, width: 420, height: 28, rotate: 0, textType: 'footer', content: '<p><span style="font-size: 13px;">Source: Neighborhood Library Guide</span></p>' },
    ],
  }
  const tplOutline = extractSlideOutline(templateCover, { viewportHeight: 562.5 })
  assert.equal(tplOutline.items.length, 0, 'template cover content-typed subtitle stays out of items')
  assert.ok(tplOutline.subtitle?.includes('A plain-English guide for first-time volunteers'))
  assert.equal(tplOutline.references?.length, 1)
  assert.ok(!getRemixLayoutIds(tplOutline).includes('three-cards'))
  const tplRemixed = reflowSlideToLayout(templateCover, 'title-content', theme, 1000, 0.5625, { outline: tplOutline })
  const tplText = tplRemixed.elements.map(el => (el.type === 'text' ? el.content : '')).join('\n')
  assert.ok(tplText.includes('Source: Neighborhood Library Guide'), 'cover reference footer is preserved')
  for (const placeholder of placeholderSnippets) {
    assert.ok(!tplText.includes(placeholder), `template cover must not emit ${placeholder}`)
  }

  // Image-only slide and subtitle-only outline never fabricate "Slide Title" or placeholder bullets
  const photoOnly = {
    id: 'photo-only',
    elements: [
      { id: 'img-only', type: 'image', left: 100, top: 60, width: 700, height: 420, rotate: 0, src: 'https://example.com/photo.jpg', fixedRatio: true },
    ],
  }
  const photoOutline = extractSlideOutline(photoOnly, { viewportHeight: 562.5 })
  assert.ok(getRemixLayoutIds(photoOutline).includes('visual-left'))
  const photoRemixed = reflowSlideToLayout(photoOnly, 'title-content', theme, 1000, 0.5625, { outline: photoOutline })
  const photoText = photoRemixed.elements.map(el => (el.type === 'text' ? el.content : '')).join('\n')
  assert.ok(!photoText.includes('Slide Title'), 'photo-only slide must not fabricate Slide Title')
  for (const placeholder of placeholderSnippets) {
    assert.ok(!photoText.includes(placeholder), `photo-only slide must not emit ${placeholder}`)
  }

  const subtitleOnlyRemixed = reflowSlideToLayout(
    { id: 'sub-only', elements: [] },
    'title-content',
    theme,
    1000,
    0.5625,
    { outline: { title: '', subtitle: 'Standalone Cover Tagline', items: [] } },
  )
  const subOnlyText = subtitleOnlyRemixed.elements.map(el => (el.type === 'text' ? el.content : '')).join('\n')
  assert.ok(subOnlyText.includes('Standalone Cover Tagline'))
  assert.ok(!subOnlyText.includes('Slide Title'), 'subtitle-only outline must not fabricate Slide Title')
})
