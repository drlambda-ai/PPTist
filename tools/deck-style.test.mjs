/* eslint-env node */
/* global globalThis */
import { test } from 'node:test'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'
import tinycolor from 'tinycolor2'

const built = await build({
  entryPoints: ['src/utils/deckStyleHelpers.ts'],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
})

const {
  applyCopiedPageStyle,
  canResolveOwnImages,
  cleanSlidesToWhiteCanvas,
  collectRemoveImageTargets,
  fixSlideThemeContrast,
  insertBackElements,
  matchesTextScope,
  pickDominantFont,
  planEqualizedFontSizes,
  resolveEqualizedRunSize,
  resolveUnkeptContentImage,
  shouldKeepImage,
  summarizeDoneForCompletenessCheck,
  syncShapePathFormula,
} = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`)

const deps = {
  width: 960,
  height: 540,
  isBackdrop: (el) => el.type === 'image' && el.width >= 900 && el.height >= 500,
  isBand: (el) => ['#00000080', '#FFFFFFD9', '#FFFFFFB3'].includes(String(el.fill || '').toUpperCase()),
  elText: (el) => String(el.type === 'text' ? el.content || '' : el.text?.content || '').split('<').map(s => s.slice(s.indexOf('>') + 1)).join('').trim(),
  readingOrder: (sl) => sl.elements || [],
  copiedBackground: (sl) => JSON.parse(JSON.stringify(sl.background || { type: 'solid', color: '#FFFFFF' })),
}

test('applyCopiedPageStyle copies separate title/body colours, fonts and card fills while keeping readable contrast', () => {
  const src = {
    id: 'src',
    background: { type: 'solid', color: '#F8FAFC' },
    elements: [
      {
        id: 't0',
        type: 'text',
        textType: 'title',
        left: 60,
        top: 30,
        width: 800,
        height: 60,
        defaultColor: '#0F172A',
        defaultFontName: 'Georgia',
        content: '<p style="color: #0F172A; font-family: Georgia">Title</p>',
      },
      {
        id: 'b1',
        type: 'text',
        left: 60,
        top: 120,
        width: 260,
        height: 220,
        fill: '#E2E8F0',
        outline: { width: 2, style: 'solid', color: '#3B82F6' },
        defaultColor: '#1E293B',
        defaultFontName: 'Inter',
        content: '<p style="color: #1E293B; font-family: Inter">Card 1</p>',
      },
      {
        id: 'b2',
        type: 'text',
        left: 340,
        top: 120,
        width: 260,
        height: 220,
        fill: '#E2E8F0',
        outline: { width: 2, style: 'solid', color: '#3B82F6' },
        defaultColor: '#1E293B',
        defaultFontName: 'Inter',
        content: '<p style="color: #1E293B; font-family: Inter">Card 2</p>',
      },
    ],
  }

  const target = {
    id: 'target',
    background: { type: 'solid', color: '#111111' },
    elements: [
      {
        id: 'tt',
        type: 'text',
        textType: 'title',
        left: 60,
        top: 30,
        width: 800,
        height: 60,
        defaultColor: '#FF0000',
        defaultFontName: 'Arial',
        content: '<p style="color: #FF0000; font-family: Arial">Other Title</p>',
      },
      {
        id: 'tb1',
        type: 'text',
        left: 60,
        top: 120,
        width: 260,
        height: 220,
        defaultColor: '#AAAAAA',
        defaultFontName: 'Comic Sans MS',
        content: '<p style="color: #AAAAAA; font-family: Comic Sans MS">Box 1</p>',
      },
      {
        id: 'tb2',
        type: 'text',
        left: 340,
        top: 120,
        width: 260,
        height: 220,
        fill: '#FEF08A',
        defaultColor: '#000000',
        defaultFontName: 'Verdana',
        content: '<p style="color: #000000; font-family: Verdana">Box 2</p>',
      },
    ],
  }

  const res = applyCopiedPageStyle(src, target, deps)
  assert.equal(res.background.color, '#F8FAFC')
  const [title, box1, box2] = res.elements
  assert.equal(title.defaultColor, '#0F172A')
  assert.equal(title.defaultFontName, 'Georgia')
  assert.equal(box1.fill, '#E2E8F0')
  assert.equal(box1.outline?.color, '#3B82F6')
  assert.equal(box1.defaultColor, '#1E293B')
  assert.equal(box1.defaultFontName, 'Inter')
  assert.equal(box2.fill, '#E2E8F0')
  assert.equal(box2.defaultColor, '#1E293B')
  assert.equal(box2.defaultFontName, 'Inter')
})

test('applyCopiedPageStyle rescues dark text when source card fill is dark', () => {
  const src = {
    id: 'src',
    background: { type: 'solid', color: '#0F172A' },
    elements: [
      { id: 't0', type: 'text', textType: 'title', left: 40, top: 20, width: 500, height: 50, defaultColor: '#FFFFFF', content: '<p>Head</p>' },
      { id: 'c0', type: 'shape', left: 40, top: 100, width: 300, height: 200, fill: '#1E293B', text: { type: 'content', defaultColor: '#0F172A', content: '<p>Unreadable on src</p>' } },
    ],
  }
  const target = {
    id: 'tgt',
    background: { type: 'solid', color: '#FFFFFF' },
    elements: [
      { id: 't1', type: 'text', textType: 'title', left: 40, top: 20, width: 500, height: 50, defaultColor: '#000000', content: '<p>Target Head</p>' },
      { id: 'c1', type: 'text', left: 40, top: 100, width: 300, height: 200, fill: '#F1F5F9', defaultColor: '#000000', content: '<p>Target Body</p>' },
    ],
  }

  const res = applyCopiedPageStyle(src, target, deps)
  const card = res.elements[1]
  assert.equal(card.fill, '#1E293B')
  assert.ok(tinycolor.readability(card.defaultColor, card.fill) >= 2.5)
})

test('fixSlideThemeContrast rescues unreadable card and slide text after apply_theme', () => {
  const slide = {
    id: 's1',
    background: { type: 'solid', color: '#111827' },
    elements: [
      { id: 'ok', type: 'text', left: 40, top: 20, width: 400, height: 50, defaultColor: '#F9FAFB', content: '<p style="color: #F9FAFB">Good</p>' },
      { id: 'badBg', type: 'text', left: 40, top: 90, width: 400, height: 50, defaultColor: '#1F2937', content: '<p style="color: #1F2937">Too dark on dark bg</p>' },
      { id: 'badCard', type: 'text', left: 40, top: 180, width: 400, height: 120, fill: '#FF2800', defaultColor: '#E11D48', content: '<p style="color: #E11D48">Low contrast red card</p>' },
    ],
  }

  const patches = fixSlideThemeContrast(slide, '#FFFFFF', deps.isBand, deps.elText)
  assert.equal(patches.length, 2)
  assert.equal(patches[0].id, 'badBg')
  assert.ok(tinycolor.readability(patches[0].props.defaultColor, '#111827') >= 2.5)
  assert.equal(patches[1].id, 'badCard')
  assert.ok(tinycolor.readability(patches[1].props.defaultColor, '#FF2800') >= 2.5)
})

test('canResolveOwnImages and shouldKeepImage preserve user assets and remove added images', () => {
  const attached = new Set(['https://cdn.example.com/user.png'])
  const pics = { ai1: 'server room' }
  const slides = [
    {
      id: 'p1',
      elements: [
        { id: 'bg', type: 'image', width: 960, height: 540, src: 'https://cdn.example.com/bg.png' },
        { id: 'u1', type: 'image', width: 200, height: 200, src: 'https://cdn.example.com/user.png' },
        { id: 'ai1', type: 'image', width: 200, height: 200, src: 'https://cdn.example.com/ai.png' },
      ],
    },
  ]

  assert.equal(canResolveOwnImages(slides, attached, pics), true)
  assert.equal(shouldKeepImage(slides[0].elements[0], { backdropsStay: true, keepOwn: true, isBackdrop: true, attached, pics }), true)
  assert.equal(shouldKeepImage(slides[0].elements[1], { backdropsStay: true, keepOwn: true, isBackdrop: false, attached, pics }), true)
  assert.equal(shouldKeepImage(slides[0].elements[2], { backdropsStay: true, keepOwn: true, isBackdrop: false, attached, pics }), false)

  assert.equal(canResolveOwnImages(slides, new Set(), {}), false)
})

const chatBuilt = await build({
  entryPoints: ['api/tools/deck_chat.ts'],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
})

const { default: deckChatHandler } = await import(`data:text/javascript;base64,${Buffer.from(chatBuilt.outputFiles[0].text).toString('base64')}`)

test('deck_chat prompt rules avoid ask_user on complaints and exclude ask_user on short answers to open questions', async () => {
  const promptSrc = readFileSync('api/tools/deck_chat.ts', 'utf8')
  assert.ok(promptSrc.includes('A whole-deck complaint'))
  assert.ok(promptSrc.includes('NEVER call ask_user for aesthetic complaints'))
  assert.ok(promptSrc.includes('NO [image ...]'))
  assert.ok(promptSrc.includes('NEVER change_image or add_image'))
  assert.ok(promptSrc.includes('NEVER pick plain "Arial"'))
  assert.ok(promptSrc.includes('execute directly'))
  assert.ok(promptSrc.includes('Attached pictures'))

  const chatEditSrc = readFileSync('api/tools/chat_edit.ts', 'utf8')
  assert.ok(chatEditSrc.includes('in the language of the instruction'))
  assert.ok(chatEditSrc.includes('Non-fixedHeight text elements auto-size their height'))

  const panelSrc = readFileSync('src/views/Editor/TemplateDeckPanel.vue', 'utf8')
  assert.ok(panelSrc.includes('if (e instanceof NoChange && (e as any).reason) free.push(String((e as any).reason))'))

  const capturedTools = []
  const origFetch = globalThis.fetch
  const origKey = process.env.OPENAI_API_KEY
  process.env.OPENAI_API_KEY = 'test-key'
  globalThis.fetch = (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}'))
    capturedTools.push((body.tools || []).map(t => t.name))
    return Promise.resolve(new Response(JSON.stringify({
      output: [{ type: 'function_call', name: 'edit_all_pages', arguments: JSON.stringify({ instruction: 'first person', every_page: true, language: 'French', cite_files: false, pages: [], users_text: false, style_only: false, across_pages: false }) }],
      usage: {},
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  }
  try {
    const invoke = (body) => new Promise((resolve) => {
      const res = {
        headersSent: false,
        setHeader() {},
        status() {
          return res
        },
        json(o) {
          resolve(o)
        },
        send(o) {
          resolve(o)
        },
        end() {
          resolve(null)
        },
      }
      deckChatHandler({ method: 'POST', body, headers: {} }, res)
    })

    await invoke({
      instruction: 'oui',
      pages: ['1. Intro'],
      current: 1,
      pending: { request: 'rewrite in first person', question: 'Voice or text?', options: ['Voice', 'Text'] },
    })
    assert.equal(capturedTools[0].includes('ask_user'), false)

    await invoke({
      instruction: 'make slides nicer',
      pages: ['1. Intro'],
      current: 1,
    })
    assert.equal(capturedTools[1].includes('ask_user'), true)
  }
  finally {
    globalThis.fetch = origFetch
    if (origKey === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = origKey
  }
})

test('deck_chat keeps gpt-6-luna default when GEMINI_API_KEY is set and falls back via Gemini/Vertex', async () => {
  const origFetch = globalThis.fetch
  const origOai = process.env.OPENAI_API_KEY
  const origGem = process.env.GEMINI_API_KEY
  const origVtxTok = process.env.GOOGLE_VERTEX_TOKEN
  const origVtxProj = process.env.VERTEX_PROJECT
  const origRouter = process.env.DECK_ROUTER_MODEL

  process.env.OPENAI_API_KEY = 'test-oai'
  process.env.GEMINI_API_KEY = 'test-gem'
  process.env.GOOGLE_VERTEX_TOKEN = 'test-vtx'
  process.env.VERTEX_PROJECT = 'drlambda-483713'
  delete process.env.DECK_ROUTER_MODEL

  const urls = []
  globalThis.fetch = (url) => {
    const u = String(url)
    urls.push(u)
    if (u.includes('api.openai.com')) {
      return Promise.resolve(new Response('openai down', { status: 503 }))
    }
    if (u.includes('generativelanguage.googleapis.com')) {
      return Promise.resolve(new Response('quota exceeded', { status: 429 }))
    }
    return Promise.resolve(new Response(JSON.stringify({
      choices: [{
        message: {
          tool_calls: [{ function: { name: 'edit_page', arguments: JSON.stringify({ index: 1, instruction: 'polish', page_named: false, translate_to: '', hard: false, redesign: true, new_content: false, whole_deck_option: '', user_said_whole_deck: false, source_pages: [], language: '' }) } }],
        },
      }],
      usage: {},
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  }

  try {
    const resObj = await new Promise((resolve) => {
      const res = {
        headersSent: false,
        setHeader() {},
        status() {
          return res
        },
        json(o) {
          resolve(o)
        },
        send(o) {
          resolve(o)
        },
        end() {
          resolve(null)
        },
      }
      deckChatHandler({ method: 'POST', body: { instruction: 'polish this slide', pages: ['1. Intro'], current: 1 }, headers: {} }, res)
    })
    assert.equal(resObj.calls[0].action, 'edit_page')
    assert.ok(urls[0].includes('api.openai.com/v1/responses'))
    assert.ok(urls[1].includes('generativelanguage.googleapis.com'))
    assert.ok(urls[2].includes('aiplatform.googleapis.com'))
  }
  finally {
    globalThis.fetch = origFetch
    if (origOai === undefined) {
      delete process.env.OPENAI_API_KEY
    }
    else {
      process.env.OPENAI_API_KEY = origOai
    }
    if (origGem === undefined) {
      delete process.env.GEMINI_API_KEY
    }
    else {
      process.env.GEMINI_API_KEY = origGem
    }
    if (origVtxTok === undefined) {
      delete process.env.GOOGLE_VERTEX_TOKEN
    }
    else {
      process.env.GOOGLE_VERTEX_TOKEN = origVtxTok
    }
    if (origVtxProj === undefined) {
      delete process.env.VERTEX_PROJECT
    }
    else {
      process.env.VERTEX_PROJECT = origVtxProj
    }
    if (origRouter === undefined) {
      delete process.env.DECK_ROUTER_MODEL
    }
    else {
      process.env.DECK_ROUTER_MODEL = origRouter
    }
  }
})

test('deck_chat honors explicit DECK_ROUTER_MODEL=gemini-2.5-flash and falls back through Vertex AI to OpenAI', async () => {
  const origFetch = globalThis.fetch
  const origOai = process.env.OPENAI_API_KEY
  const origGem = process.env.GEMINI_API_KEY
  const origVtxTok = process.env.GOOGLE_VERTEX_TOKEN
  const origVtxProj = process.env.VERTEX_PROJECT
  const origRouter = process.env.DECK_ROUTER_MODEL

  process.env.OPENAI_API_KEY = 'test-oai'
  process.env.GEMINI_API_KEY = 'test-gem'
  process.env.GOOGLE_VERTEX_TOKEN = 'test-vtx'
  process.env.VERTEX_PROJECT = 'drlambda-483713'
  process.env.DECK_ROUTER_MODEL = 'gemini-2.5-flash'

  const urls = []
  globalThis.fetch = (url) => {
    const u = String(url)
    urls.push(u)
    if (u.includes('generativelanguage.googleapis.com')) {
      return Promise.resolve(new Response('quota exceeded', { status: 429 }))
    }
    if (u.includes('aiplatform.googleapis.com')) {
      return Promise.resolve(new Response('permission denied', { status: 403 }))
    }
    return Promise.resolve(new Response(JSON.stringify({
      output: [{ type: 'function_call', name: 'edit_page', arguments: JSON.stringify({ index: 1, instruction: 'polish', page_named: false, translate_to: '', hard: false, redesign: true, new_content: false, whole_deck_option: '', user_said_whole_deck: false, source_pages: [], language: '' }) }],
      usage: {},
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  }

  try {
    const resObj = await new Promise((resolve) => {
      const res = {
        headersSent: false,
        setHeader() {},
        status() {
          return res
        },
        json(o) {
          resolve(o)
        },
        send(o) {
          resolve(o)
        },
        end() {
          resolve(null)
        },
      }
      deckChatHandler({ method: 'POST', body: { instruction: 'polish this slide', pages: ['1. Intro'], current: 1 }, headers: {} }, res)
    })
    assert.equal(resObj.calls[0].action, 'edit_page')
    assert.ok(urls[0].includes('generativelanguage.googleapis.com'))
    assert.ok(urls[1].includes('aiplatform.googleapis.com'))
    assert.ok(urls[2].includes('api.openai.com/v1/responses'))
  }
  finally {
    globalThis.fetch = origFetch
    if (origOai === undefined) {
      delete process.env.OPENAI_API_KEY
    }
    else {
      process.env.OPENAI_API_KEY = origOai
    }
    if (origGem === undefined) {
      delete process.env.GEMINI_API_KEY
    }
    else {
      process.env.GEMINI_API_KEY = origGem
    }
    if (origVtxTok === undefined) {
      delete process.env.GOOGLE_VERTEX_TOKEN
    }
    else {
      process.env.GOOGLE_VERTEX_TOKEN = origVtxTok
    }
    if (origVtxProj === undefined) {
      delete process.env.VERTEX_PROJECT
    }
    else {
      process.env.VERTEX_PROJECT = origVtxProj
    }
    if (origRouter === undefined) {
      delete process.env.DECK_ROUTER_MODEL
    }
    else {
      process.env.DECK_ROUTER_MODEL = origRouter
    }
  }
})

test('matchesTextScope isolates selected elements when present and falls back otherwise', () => {
  const sl = {
    id: 's1',
    elements: [
      { id: 't1', type: 'text', textType: 'title', content: '<p>Heading</p>', defaultFontName: 'Inter' },
      { id: 'b1', type: 'text', content: '<p>Active box</p>', defaultFontName: 'Roboto' },
      { id: 'b2', type: 'shape', text: { content: '<p>Summary box</p>', defaultFontName: 'Roboto' } },
      { id: 'img1', type: 'image', src: 'https://example.com/a.jpg' },
    ],
  }
  const isTitle = (_s, e) => e.id === 't1'
  assert.equal(matchesTextScope(sl, sl.elements[0], 'selected', ['b1'], isTitle, deps.elText), false)
  assert.equal(matchesTextScope(sl, sl.elements[1], 'selected', ['b1'], isTitle, deps.elText), true)
  assert.equal(matchesTextScope(sl, sl.elements[2], 'selected', ['b1'], isTitle, deps.elText), false)
  assert.equal(matchesTextScope(sl, sl.elements[3], 'selected', ['img1'], isTitle, deps.elText), false)
  // No text-bearing element selected -> safely applies to all text elements on slide
  assert.equal(matchesTextScope(sl, sl.elements[0], 'selected', [], isTitle, deps.elText), true)
  assert.equal(matchesTextScope(sl, sl.elements[2], 'body', ['b1'], isTitle, deps.elText), true)
  assert.equal(matchesTextScope(sl, sl.elements[0], 'titles', ['b1'], isTitle, deps.elText), true)
})

test('pickDominantFont picks the most common explicit font across slides', () => {
  const slides = [
    {
      id: 's1',
      elements: [
        { id: 'a', type: 'text', content: '<p>One</p>', defaultFontName: 'Georgia' },
        { id: 'b', type: 'text', content: '<p style="font-family: Inter;">Two</p>' },
      ],
    },
    {
      id: 's2',
      elements: [
        { id: 'c', type: 'text', content: '<p>Three</p>', defaultFontName: 'Inter' },
        { id: 'd', type: 'shape', text: { content: '<p>Four</p>', defaultFontName: 'Inter' } },
      ],
    },
  ]
  assert.equal(pickDominantFont(slides, deps.elText), 'Inter')
  assert.equal(pickDominantFont([{ id: 'empty', elements: [] }], deps.elText), '')
})

test('applyCopiedPageStyle strips full-slide shape tint overlays and resolveUnkeptContentImage prefers unkept content images', () => {
  const src = {
    id: 'src',
    background: { type: 'solid', color: '#ffffff' },
    elements: [
      { id: 't1', type: 'text', textType: 'title', content: '<p><span style="color: #111827;">Title</span></p>' },
    ],
  }
  const target = {
    id: 'dst',
    background: { type: 'solid', color: '#ffffff' },
    elements: [
      { id: 'overlay', type: 'shape', left: 0, top: 0, width: 960, height: 540, fill: 'rgba(28, 173, 228, 0.2)' },
      { id: 'dst-title', type: 'text', textType: 'title', left: 50, top: 40, width: 800, height: 60, content: '<p>Target</p>' },
    ],
  }
  const out = applyCopiedPageStyle(src, target, deps)
  assert.equal(out.elements.some(e => e.id === 'overlay'), false)
  assert.equal(out.elements.some(e => e.id === 'dst-title'), true)
  // Two content pictures where image 1 is kept -> chooses content image 2 (never background 0)
  assert.equal(resolveUnkeptContentImage(2, new Set([1]), () => true), 2)
  // One content picture and it is kept -> falls back to background 0
  assert.equal(resolveUnkeptContentImage(1, new Set([1]), () => true), 0)
  assert.equal(resolveUnkeptContentImage(0, new Set(), () => true), -1)
})

test('cleanSlidesToWhiteCanvas lightens neutral dark card shapes on dark decks while preserving accents, badges, charts and photos', () => {
  const darkDeck = [
    {
      id: 'dark-slide',
      background: { type: 'solid', color: '#18181b' },
      elements: [
        // Outlined neutral dark card (14.4% area) with overlaid white text
        {
          id: 'card-bg',
          type: 'shape',
          left: 40,
          top: 100,
          width: 280,
          height: 290,
          fill: '#27272a',
          outline: { style: 'solid', width: 1, color: '#3f3f46' },
        },
        {
          id: 'card-overlay-text',
          type: 'text',
          left: 60,
          top: 120,
          width: 240,
          height: 120,
          defaultColor: '#ffffff',
          content: '<p><span style="color: #f8fafc;">Revenue Growth</span></p>',
        },
        // Unoutlined neutral dark card shape with embedded white text (10.7% area)
        {
          id: 'card-embedded',
          type: 'shape',
          left: 340,
          top: 100,
          width: 260,
          height: 230,
          fill: '#1e1e2e',
          text: {
            type: 'content',
            defaultColor: '#ffffff',
            content: '<p><span style="color: #e2e8f0;">Embedded card copy</span></p>',
          },
        },
        // Bright saturated accent card (blue, hsl.s > 0.25) -> stays untouched
        {
          id: 'accent-card',
          type: 'shape',
          left: 620,
          top: 100,
          width: 260,
          height: 230,
          fill: '#1d4ed8',
          outline: { style: 'solid', width: 1, color: '#3b82f6' },
          text: {
            type: 'content',
            defaultColor: '#ffffff',
            content: '<p><span style="color: #ffffff;">Accent KPI</span></p>',
          },
        },
        // Small neutral dark pill badge (< 3% area: 90x32 = 2880 / 562500 = 0.51%) -> stays untouched
        {
          id: 'small-badge',
          type: 'shape',
          left: 40,
          top: 30,
          width: 90,
          height: 32,
          fill: '#262626',
          text: {
            type: 'content',
            defaultColor: '#ffffff',
            content: '<p>NEW</p>',
          },
        },
        // Chart and content photo -> untouched
        { id: 'chart1', type: 'chart', left: 620, top: 350, width: 260, height: 150, fill: '#27272a', textColor: '#ffffff' },
        { id: 'photo1', type: 'image', left: 40, top: 410, width: 180, height: 110, src: 'https://example.com/p.jpg' },
      ],
    },
  ]

  const cleaned = cleanSlidesToWhiteCanvas(darkDeck, 1000, 562.5)
  const els = cleaned[0].elements
  const byId = Object.fromEntries(els.map(e => [e.id, e]))

  assert.equal(cleaned[0].background.color, '#ffffff')
  // Neutral dark cards lightened to #f8fafc
  assert.equal(byId['card-bg'].fill, '#f8fafc')
  assert.equal(byId['card-bg'].outline?.color, '#e2e8f0')
  assert.equal(byId['card-overlay-text'].defaultColor, '#1e293b')
  assert.ok(byId['card-overlay-text'].content.includes('#1e293b'))

  assert.equal(byId['card-embedded'].fill, '#f8fafc')
  assert.equal(byId['card-embedded'].outline, undefined)
  assert.equal(byId['card-embedded'].text.defaultColor, '#1e293b')
  assert.ok(byId['card-embedded'].text.content.includes('#1e293b'))

  // Brightly colored accent card, small badge, chart fill, photo all untouched
  assert.equal(byId['accent-card'].fill, '#1d4ed8')
  assert.equal(byId['accent-card'].outline?.color, '#3b82f6')
  assert.equal(byId['accent-card'].text.defaultColor, '#ffffff')
  assert.equal(byId['small-badge'].fill, '#262626')
  assert.equal(byId['chart1'].fill, '#27272a')
  assert.equal(byId['photo1'].src, 'https://example.com/p.jpg')

  // Already-light deck keeps deliberate neutral dark card untouched
  const lightDeck = [
    {
      id: 'light-slide',
      background: { type: 'solid', color: '#ffffff' },
      elements: [
        {
          id: 'intentional-dark',
          type: 'shape',
          left: 40,
          top: 100,
          width: 280,
          height: 260,
          fill: '#262626',
          text: { type: 'content', defaultColor: '#ffffff', content: '<p>Highlight</p>' },
        },
      ],
    },
  ]
  const cleanedLight = cleanSlidesToWhiteCanvas(lightDeck, 1000, 562.5)
  assert.equal(cleanedLight[0].elements[0].fill, '#262626')
  assert.equal(cleanedLight[0].elements[0].text.defaultColor, '#ffffff')
})

test('collectRemoveImageTargets removes all stacked full-slide backdrop images and non-flat slide background image', () => {
  const slide = {
    id: 'p1',
    background: { type: 'image', image: { src: 'https://example.com/bg.jpg' } },
    elements: [
      { id: 'bg1', type: 'image', left: 0, top: 0, width: 960, height: 540, src: 'a.jpg' },
      { id: 'scrim', type: 'shape', left: 0, top: 0, width: 960, height: 540, fill: '#ffffff33' },
      { id: 'bg2', type: 'image', left: 0, top: 0, width: 960, height: 540, src: 'b.jpg' },
      { id: 'title', type: 'text', left: 60, top: 180, width: 700, height: 80, content: '<p>Title</p>' },
    ],
  }
  const res = collectRemoveImageTargets(slide, {
    images: [0],
    noPicturesAtAll: false,
    backdropsStay: false,
    onlyFullPicture: false,
    isFlat: false,
    pictures: [slide.elements[0]],
    isBackdrop: deps.isBackdrop,
    isLogo: () => false,
    kept: () => false,
  })
  assert.deepEqual(res.dropIds, ['bg1', 'bg2'])
  assert.equal(res.clearSlideBackground, true)

  // Flat imported picture slide must never clear its background
  const flatSlide = { ...slide, background: { type: 'image', image: { src: 'flat.jpg', imported: true } } }
  const flatRes = collectRemoveImageTargets(flatSlide, {
    images: [0],
    noPicturesAtAll: false,
    backdropsStay: false,
    onlyFullPicture: false,
    isFlat: true,
    pictures: [slide.elements[0]],
    isBackdrop: deps.isBackdrop,
    isLogo: () => false,
    kept: () => false,
  })
  assert.equal(flatRes.clearSlideBackground, false)

  // Imported slide with text overlay (isFlat: false) must preserve its imported background
  // during bulk/deck-wide image removal (both default and noPicturesAtAll) when background 0 is not explicitly targeted
  const importedOverlaySlide = {
    id: 'p-imp',
    background: { type: 'image', image: { src: 'imported-render.png', imported: true } },
    elements: [
      { id: 't1', type: 'text', left: 60, top: 80, width: 400, height: 60, content: '<p>Overlay</p>' },
    ],
  }
  for (const noPicturesAtAll of [false, true]) {
    const bulkRes = collectRemoveImageTargets(importedOverlaySlide, {
      images: undefined,
      noPicturesAtAll,
      backdropsStay: false,
      onlyFullPicture: false,
      isFlat: false,
      pictures: [],
      isBackdrop: deps.isBackdrop,
      isLogo: () => false,
      kept: () => false,
    })
    assert.deepEqual(bulkRes.dropIds, [])
    assert.equal(bulkRes.clearSlideBackground, false)
  }
  // Explicit background targeting (images: [0]) on a non-flat slide still clears it
  const explicitRes = collectRemoveImageTargets(importedOverlaySlide, {
    images: [0],
    noPicturesAtAll: false,
    backdropsStay: false,
    onlyFullPicture: false,
    isFlat: false,
    pictures: [],
    isBackdrop: deps.isBackdrop,
    isLogo: () => false,
    kept: () => false,
  })
  assert.equal(explicitRes.clearSlideBackground, true)
})

test('syncShapePathFormula recomputes viewBox and SVG path when pathFormula shapes are resized or mismatched', () => {
  const formulas = {
    roundRect: {
      editable: true,
      defaultValue: [0.125],
      formula: (w, h, values) => {
        const r = Math.min(w, h) * values[0]
        return `M ${r} 0 L ${w - r} 0 L ${w} ${h} L 0 ${h} Z`
      },
    },
  }
  const brokenHeader = {
    id: '_p2OiEXjBX',
    type: 'shape',
    left: 40,
    top: 130,
    width: 880,
    height: 48,
    viewBox: [425, 190],
    path: 'M 9.6 0 L 250.4 0 L 260 354.5 L 0 354.5 Z',
    pathFormula: 'roundRect',
  }
  const fixed = syncShapePathFormula(brokenHeader, formulas, brokenHeader)
  assert.deepEqual(fixed.viewBox, [880, 48])
  assert.equal(fixed.path, 'M 6 0 L 874 0 L 880 48 L 0 48 Z')
  assert.deepEqual(fixed.keypoints, [0.125])
})

test('insertBackElements places new table header bar above larger container panel and behind header text', () => {
  const stay = [
    { id: 'panel', type: 'shape', left: 40, top: 130, width: 880, height: 380, fill: '#FFFFFF' },
    { id: 'hdrText', type: 'text', left: 56, top: 132, width: 240, height: 45, content: '<p>Care approach</p>' },
  ]
  const back = [
    { id: 'hdrBar', type: 'shape', left: 40, top: 130, width: 880, height: 48, fill: '#1E3A5F' },
  ]
  const ordered = insertBackElements(stay, back, () => false, deps.elText)
  assert.deepEqual(ordered.map(e => e.id), ['panel', 'hdrBar', 'hdrText'])
})

test('summarizeDoneForCompletenessCheck preserves all place_texts page numbers and step outcome', () => {
  const longItems = [1, 2, 3, 4, 5, 6, 7].map(page => ({
    page,
    text: `Slide ${page} ` + 'lorem ipsum dolor sit amet '.repeat(12),
  }))
  const entry = `place_texts ${JSON.stringify({ items: longItems, whole_deck: false })} -> Placed your text on 7 pages.`
  const summary = summarizeDoneForCompletenessCheck(entry)
  assert.equal(summary, 'place_texts (placed user text on pages 1, 2, 3, 4, 5, 6, 7) -> Placed your text on 7 pages.')
})

test('planEqualizedFontSizes unifies uneven card headings and body sizes separately while preserving slide title', () => {
  const slide = {
    id: 'p10',
    elements: [
      { id: 'title', type: 'shape', text: { content: '<p><span style="font-size: 34px;font-weight: bold;">Secure Every Available Mark</span></p>' } },
      { id: 'h1', type: 'shape', text: { content: '<p><span style="font-size: 18px;font-weight: bold;">Adjust Your Pace</span></p>' } },
      { id: 'h2', type: 'shape', text: { content: '<p><span style="font-size: 16px;font-weight: bold;">Review Flagged Items</span></p>' } },
      { id: 'h3', type: 'shape', text: { content: '<p><span style="font-size: 18px;font-weight: bold;">Answer Every Question</span></p>' } },
      { id: 'b1', type: 'shape', text: { content: '<p><span style="font-size: 12px;">Compare remaining time with unanswered questions, then set a realistic pace.</span></p>' } },
      { id: 'b2', type: 'shape', text: { content: '<p><span style="font-size: 18px;">Make an informed choice on every item; check whether the exam penalizes wrong answers.</span></p>' } },
    ],
  }
  const pxOf = (h) => [...h.matchAll(/font-size:\s*([\d.]+)px/g)].map(m => Number(m[1]))
  const plan = planEqualizedFontSizes([slide], ['p10'], {
    scope: 'all',
    inScope: () => true,
    isTitle: (_sl, el) => el.id === 'title',
    htmlOf: el => el.text.content,
    elText: deps.elText,
    pxSizesOf: pxOf,
  })
  assert.equal(plan.has('title'), false)
  assert.equal(plan.get('h1'), 16)
  assert.equal(plan.has('h2'), false)
  assert.equal(plan.get('h3'), 16)
  assert.equal(plan.has('b1'), false)
  assert.equal(plan.get('b2'), 12)
})

test('collectRemoveImageTargets keeps non-flat slide.background when keepOwn is true', () => {
  const slide = {
    id: 'p1',
    background: { type: 'image', image: { src: 'user-bg.jpg' } },
    elements: [
      { id: 'bg1', type: 'image', left: 0, top: 0, width: 960, height: 540, src: 'bg1.jpg' },
    ],
  }
  const res = collectRemoveImageTargets(slide, {
    images: [0],
    noPicturesAtAll: false,
    backdropsStay: false,
    keepOwn: true,
    onlyFullPicture: false,
    isFlat: false,
    pictures: [slide.elements[0]],
    isBackdrop: deps.isBackdrop,
    isLogo: () => false,
    kept: () => true,
  })
  assert.deepEqual(res.dropIds, [])
  assert.equal(res.clearSlideBackground, false)
})

test('syncShapePathFormula validates partial or non-finite keypoints against defaultValue on 2-keypoint shapes', () => {
  const formulas = {
    arrow: {
      editable: true,
      defaultValue: [0.25, 0.5],
      formula: (w, h, values) => `M 0 ${h * values[0]} L ${w * values[1]} 0 L ${w} ${h} Z`,
    },
  }
  const partial = syncShapePathFormula({
    id: 's1',
    type: 'shape',
    width: 200,
    height: 100,
    viewBox: [100, 100],
    pathFormula: 'arrow',
    keypoints: [0.2],
  }, formulas)
  assert.deepEqual(partial.keypoints, [0.2, 0.5])
  assert.equal(partial.path.includes('NaN'), false)
  assert.equal(partial.path, 'M 0 20 L 100 0 L 200 100 Z')

  const invalid = syncShapePathFormula({
    id: 's2',
    type: 'shape',
    width: 200,
    height: 100,
    viewBox: [100, 100],
    pathFormula: 'arrow',
    keypoints: ['bad', null],
  }, formulas)
  assert.deepEqual(invalid.keypoints, [0.25, 0.5])
  assert.equal(invalid.path.includes('NaN'), false)
  assert.equal(invalid.path, 'M 0 25 L 100 0 L 200 100 Z')
})

test('planEqualizedFontSizes + resolveEqualizedRunSize preserve mixed-size box hierarchy and ignore micro chrome text', () => {
  const slide = {
    id: 'p10',
    elements: [
      { id: 'title', type: 'text', content: '<p><span style="font-size: 32px;font-weight: bold;">Overview</span></p>' },
      { id: 'c1', type: 'text', content: '<p><span style="font-size: 24px;font-weight: bold;">Card 1</span></p><p><span style="font-size: 18px;">Body one</span></p>' },
      { id: 'c2', type: 'text', content: '<p><span style="font-size: 16px;font-weight: bold;">Card 2</span></p><p><span style="font-size: 12px;">Body two</span></p>' },
      { id: 'footer', type: 'text', content: '<p><span style="font-size: 10px;">Created using ChatSlide</span></p>' },
      { id: 'pgnum', type: 'text', content: '<p><span style="font-size: 12px;font-weight: bold;">10</span></p>' },
    ],
  }
  const pxOf = (h) => [...h.matchAll(/font-size:\s*([\d.]+)px/g)].map(m => Number(m[1]))
  const plan = planEqualizedFontSizes([slide], ['p10'], {
    scope: 'all',
    inScope: () => true,
    isTitle: (_sl, el) => el.id === 'title',
    htmlOf: el => el.content,
    elText: deps.elText,
    pxSizesOf: pxOf,
  })
  // Micro footer (10px) and bare page number ("10") must not drag body target down to 10/12
  assert.equal(plan.has('footer'), false)
  assert.equal(plan.has('pgnum'), false)
  // c2 already has max size 16 (the group target) and must NOT be flattened to [16, 16]
  assert.equal(plan.has('c2'), false)
  // c1 scales proportionally from [24, 18] -> [16, 12]
  assert.equal(plan.get('c1'), 16)
  assert.deepEqual([24, 18].map(v => resolveEqualizedRunSize(v, [24, 18], 16)), [16, 12])
  assert.deepEqual([16, 12].map(v => resolveEqualizedRunSize(v, [16, 12], 16)), [16, 12])
})

test('TemplateDeckPanel loads Google web fonts in set_font, re-syncs fit() back shapes, defers untouched pathFormula sync past NoChange, and caps grew floors', () => {
  const panelSrc = readFileSync('src/views/Editor/TemplateDeckPanel.vue', 'utf8')

  const setFontStart = panelSrc.indexOf("if (action === 'set_font')")
  const setFontEnd = panelSrc.indexOf("if (action === 'set_font_size')", setFontStart)
  const setFontBlock = panelSrc.slice(setFontStart, setFontEnd)
  assert.ok(setFontBlock.includes('loadGoogleFonts([font])'), 'set_font must load selected Google web fonts')

  const removeStart = panelSrc.indexOf('collectRemoveImageTargets(sl,')
  const removeBlock = panelSrc.slice(removeStart, removeStart + 400)
  assert.ok(removeBlock.includes('keepOwn: args.keep_own === true'), 'remove_images must pass keepOwn to collectRemoveImageTargets')

  const editStart = panelSrc.indexOf('const editSlideWith =')
  const editEnd = panelSrc.indexOf('const namesSubject =', editStart)
  const editBlock = panelSrc.slice(editStart, editEnd)
  assert.ok(editBlock.includes('if (!c) return e'), 'editSlideWith must not mutate untouched elements before NoChange diff check')
  assert.ok(
    editBlock.includes('return syncShapePathFormula({ ...b, left: l, top: tp, width: r - l, height: bt - tp }, SHAPE_PATH_FORMULAS, b)'),
    'fit() must re-sync pathFormula after resizing an added back-layered box',
  )
  const noChangeIdx = editBlock.indexOf('if (JSON.stringify(separated) === JSON.stringify(live.elements))')
  const postSyncIdx = editBlock.indexOf('const synced = separated.map(')
  assert.ok(noChangeIdx > 0 && postSyncIdx > noChangeIdx, 'untouched pathFormula repair must run only after NoChange diff check')

  const setSizeStart = panelSrc.indexOf("if (action === 'set_font_size')")
  const setSizeEnd = panelSrc.indexOf("if (action === 'set_text_style')", setSizeStart)
  const setSizeBlock = panelSrc.slice(setSizeStart, setSizeEnd)
  assert.ok(
    setSizeBlock.includes('was[e.id].map((prevPx, i) => Math.min(prevPx || 16, nextSizes[i] ?? 16))'),
    'set_font_size must cap grew floors per span to post-edit size so fitOverflow never bounces shrunk spans up',
  )
})
