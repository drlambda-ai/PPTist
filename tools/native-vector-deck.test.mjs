/* eslint-env node */
import { test } from 'node:test'
import { Buffer } from 'node:buffer'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { build } from 'esbuild'
import tinycolor from 'tinycolor2'

const mockPlugin = {
  name: 'mock-i18n',
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^@\/i18n$/ }, () => ({
      path: 'mock-i18n',
      namespace: 'mock',
    }))
    pluginBuild.onLoad({ filter: /^mock-i18n$/, namespace: 'mock' }, () => ({
      contents: 'export const t = (k) => k\nexport const direction = "ltr"\nexport const lang = "en"',
      loader: 'js',
    }))
  },
}

const built = await build({
  entryPoints: ['src/utils/nativeVectorDeck.ts'],
  tsconfig: 'tsconfig.app.json',
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  plugins: [mockPlugin],
})

const {
  buildNativeVectorDeck,
  collectDeckTextStats,
} = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`)

const GEN_DIR = path.resolve('public/mocks/gen')
const FEATURED_IDS = ['tpl_01', 'tpl_02', 'tpl_03', 'tpl_04', 'tpl_05', 'tpl_06', 'tpl_07', 'tpl_08']
const CJK_RE = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/

const loadTemplateFromDisk = (id) =>
  JSON.parse(readFileSync(path.join(GEN_DIR, `${id}.json`), 'utf8'))

const stripTags = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

const inlineColors = (html) => {
  const out = []
  const re = /(?<![-\w])color\s*:\s*([^;"]+)/gi
  let m
  while ((m = re.exec(String(html || '')))) {
    const raw = m[1].replace(/!important/i, '').trim()
    if (raw) out.push(raw)
  }
  return out
}

const alphaComposite = (fgRaw, bgHex, opacity = 1) => {
  const base = tinycolor(bgHex).isValid() ? tinycolor(bgHex).toHexString().toLowerCase() : '#ffffff'
  if (!fgRaw || !String(fgRaw).trim()) return base
  const fg = tinycolor(String(fgRaw).trim())
  if (!fg.isValid()) return base
  const a = Math.max(0, Math.min(1, fg.getAlpha() * opacity))
  if (a <= 0.01) return base
  if (a >= 0.99) return fg.toHexString().toLowerCase()
  const f = fg.toRgb()
  const b = tinycolor(base).toRgb()
  return tinycolor({
    r: Math.round(f.r * a + b.r * (1 - a)),
    g: Math.round(f.g * a + b.g * (1 - a)),
    b: Math.round(f.b * a + b.b * (1 - a)),
  }).toHexString().toLowerCase()
}

const compositedSurfaceForElement = (el, preceding, slideBgHex) => {
  let surface = tinycolor(slideBgHex).isValid() ? tinycolor(slideBgHex).toHexString().toLowerCase() : '#ffffff'
  const h = typeof el.height === 'number' ? el.height : 40
  const cx = el.left + el.width / 2
  const cy = el.top + h / 2
  for (const cand of preceding) {
    if (cand.type !== 'shape') continue
    if (cx >= cand.left && cx <= cand.left + cand.width && cy >= cand.top && cy <= cand.top + cand.height) {
      const color = cand.gradient?.colors?.[0]?.color || cand.fill
      const op = typeof cand.opacity === 'number' ? cand.opacity : 1
      if (color) surface = alphaComposite(color, surface, op)
    }
  }
  if (el.type === 'text' && el.fill) {
    const op = typeof el.opacity === 'number' ? el.opacity : 1
    surface = alphaComposite(el.fill, surface, op)
  }
  else if (el.type === 'shape') {
    const color = el.gradient?.colors?.[0]?.color || el.fill
    const op = typeof el.opacity === 'number' ? el.opacity : 1
    if (color) surface = alphaComposite(color, surface, op)
  }
  return surface
}

const assertDeckWcagContrast = (slides, theme, label) => {
  const fallbackBg = theme?.backgroundColor || '#ffffff'
  for (let si = 0; si < slides.length; si++) {
    const slide = slides[si]
    const bgHex = slide.background?.type === 'solid' && slide.background.color
      ? slide.background.color
      : slide.background?.type === 'gradient' && slide.background.gradient?.colors?.[0]?.color
        ? slide.background.gradient.colors[0].color
        : fallbackBg
    const els = slide.elements || []
    for (let ei = 0; ei < els.length; ei++) {
      const el = els[ei]
      let html = ''
      let fallbackColor = ''
      if (el.type === 'text') {
        html = el.content || ''
        fallbackColor = el.defaultColor || theme?.fontColor || ''
      }
      else if (el.type === 'shape' && el.text) {
        html = el.text.content || ''
        fallbackColor = el.text.defaultColor || theme?.fontColor || ''
      }
      else {
        continue
      }
      const plain = stripTags(html)
      if (!plain) continue
      const surface = compositedSurfaceForElement(el, els.slice(0, ei), bgHex)
      const colors = inlineColors(html)
      const toCheck = colors.length ? colors : [fallbackColor]
      for (const fg of toCheck) {
        const ratio = tinycolor.readability(fg, surface)
        assert.ok(
          ratio >= 4.5,
          `${label} slide[${si}] el[${ei}] (${el.type}/${el.textType || el.text?.type || ''}) "${plain.slice(0, 30)}" fg=${fg} on composited surface=${surface} has WCAG contrast ${ratio.toFixed(2)} < 4.5`,
        )
      }
    }
  }
}

const MULTI_SECTION_OUTLINE = {
  title: 'Global Expansion Plan',
  subtitle: 'FY2026 Strategic Priorities and Execution Roadmap',
  includeContents: true,
  includeClosing: true,
  closingTitle: 'Thank You',
  closingSubtitle: 'Questions & Discussion',
  sections: [
    {
      title: 'Market Momentum',
      subtitle: 'Regional demand and adoption signals',
      slides: [
        {
          title: 'Core Growth Drivers',
          items: [
            { heading: 'Enterprise Demand', body: 'Multi-seat adoption doubled across North America.' },
            { heading: 'Partner Ecosystem', body: 'Channel alliances delivered 38% of net-new ARR.' },
            { heading: 'Product Velocity', body: 'Quarterly releases reduced onboarding time by half.' },
          ],
        },
        {
          title: 'Regional Priorities',
          items: [
            { heading: 'North America', body: 'Deepen enterprise field sales coverage.' },
            { heading: 'Western Europe', body: 'Launch localized onboarding and billing.' },
            { heading: 'Asia-Pacific', body: 'Expand strategic reseller partnerships.' },
          ],
        },
      ],
    },
    {
      title: 'Execution Roadmap',
      subtitle: 'Delivery milestones across engineering and GTM',
      slides: [
        {
          title: 'Quarterly Delivery Plan',
          items: [
            { heading: 'Q1 Foundation', body: 'Unified billing and SSO rollout.' },
            { heading: 'Q2 Automation', body: 'Workflow templates and analytics API.' },
            { heading: 'Q3 Scale', body: 'Multi-region failover and SLA tier.' },
            { heading: 'Q4 Expansion', body: 'Partner marketplace general availability.' },
          ],
        },
        {
          title: 'Key Operating Pillars',
          items: [
            { heading: 'Reliability First', body: 'Maintain 99.95% uptime across core pipelines.' },
            { heading: 'Customer Retention', body: 'Target net dollar retention above 122%.' },
          ],
        },
      ],
    },
  ],
}

test('gen/index.json lists all 8 featured templates first followed by 140 generated templates', () => {
  const index = JSON.parse(readFileSync(path.join(GEN_DIR, 'index.json'), 'utf8'))
  assert.equal(index.length, 148)
  const first8 = index.slice(0, 8)
  assert.deepEqual(first8.map((x) => x.id), FEATURED_IDS)
  for (const entry of first8) {
    assert.equal(entry.featured, true)
    assert.ok(Array.isArray(entry.fonts) && entry.fonts.length === 2)
    assert.ok(entry.colors && entry.colors.bg && entry.colors.primary)
  }
})

test('all 8 curated tpl_01..tpl_08 templates build clean multi-section decks with 0 CJK and minFontPx >= 14', async () => {
  for (const id of FEATURED_IDS) {
    const tpl = loadTemplateFromDisk(id)
    const { slides, theme } = await buildNativeVectorDeck({
      templateId: id,
      templateData: tpl,
      outline: MULTI_SECTION_OUTLINE,
    })

    // Cover + Contents + 2 Transitions + 4 Content + End = 9 slides
    assert.equal(slides.length, 9, `${id} should produce 9 slides`)

    const serialized = JSON.stringify({ slides, theme })
    assert.equal(CJK_RE.test(serialized), false, `${id} built deck must contain 0 CJK characters`)

    const stats = collectDeckTextStats(slides)
    assert.ok(stats.minFontPx >= 14, `${id} minFontPx (${stats.minFontPx}) must be >= 14`)
    assert.ok(stats.textCount > 20, `${id} should populate text elements across slides`)

    // Verify agenda slide populated the section titles (including shape-backed items in tpl_08)
    const contentsJson = JSON.stringify(slides[1])
    assert.ok(contentsJson.includes('Market Momentum'), `${id} contents slide should include section 1`)
    assert.ok(contentsJson.includes('Execution Roadmap'), `${id} contents slide should include section 2`)

    // Verify transition slides received sequential part numbers 01 and 02
    const trans1Json = JSON.stringify(slides[2])
    const trans2Json = JSON.stringify(slides[5])
    assert.ok(trans1Json.includes('Market Momentum'), `${id} transition 1 should carry title`)
    assert.ok(trans2Json.includes('Execution Roadmap'), `${id} transition 2 should carry title`)
    assert.ok(trans2Json.includes('02'), `${id} transition 2 should update partNumber to 02`)

    // Verify closing slide has Thank You
    const endJson = JSON.stringify(slides[slides.length - 1])
    assert.ok(endJson.includes('Thank You'), `${id} end slide should include closing title`)
  }
})

test('tpl_06 and tpl_07 preserve their authentic dark backgrounds across all built slides', async () => {
  for (const [id, expectedBg] of [['tpl_06', '#492d22'], ['tpl_07', '#003153']]) {
    const tpl = loadTemplateFromDisk(id)
    const { slides, theme } = await buildNativeVectorDeck({
      templateId: id,
      templateData: tpl,
      outline: MULTI_SECTION_OUTLINE,
    })
    assert.equal(tinycolor(theme.backgroundColor).toHexString().toLowerCase(), expectedBg)
    for (let i = 0; i < slides.length; i++) {
      const bg = slides[i].background
      assert.equal(bg?.type, 'solid', `${id} slide ${i} should keep solid dark background`)
      assert.equal(
        tinycolor(bg?.color || '').toHexString().toLowerCase(),
        expectedBg,
        `${id} slide ${i} background should stay ${expectedBg}`,
      )
    }
  }
})

test('multi-slide decks built from tpl_01 rotate across multiple native template layouts', async () => {
  const tpl = loadTemplateFromDisk('tpl_01')
  const { slides } = await buildNativeVectorDeck({
    templateId: 'tpl_01',
    templateData: tpl,
    outline: {
      title: 'Layout Rotation Check',
      includeContents: false,
      includeClosing: false,
      slides: [
        {
          title: 'First Three-Point Slide',
          items: [
            { heading: 'Alpha', body: 'First detail.' },
            { heading: 'Beta', body: 'Second detail.' },
            { heading: 'Gamma', body: 'Third detail.' },
          ],
        },
        {
          title: 'Second Three-Point Slide',
          items: [
            { heading: 'Delta', body: 'Fourth detail.' },
            { heading: 'Epsilon', body: 'Fifth detail.' },
            { heading: 'Zeta', body: 'Sixth detail.' },
          ],
        },
      ],
    },
  })

  // slides[0] = cover, slides[1] = contentIdx 0 (native match 0), slides[2] = contentIdx 1 (native match 1)
  assert.equal(slides.length, 3)
  const sig = (sl) => `${sl.elements.length}:${sl.elements.filter((e) => e.type === 'image').length}:${sl.elements.map((e) => `${e.type}@${Math.round(e.left)},${Math.round(e.top)}`).join('|')}`
  assert.notEqual(sig(slides[1]), sig(slides[2]), 'consecutive native content slides should rotate layouts')
})

test('Brand Kit override rethemes tpl_02 and tpl_07 cleanly with contrast and font enforcement', async () => {
  const brandKit = {
    name: 'Acme Corp',
    primaryColor: '#7c3aed',
    accentColor: '#f59e0b',
    backgroundColor: '#0f172a',
    textColor: '#f8fafc',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    footerText: 'Acme Corp Confidential',
  }

  for (const id of ['tpl_02', 'tpl_07']) {
    const tpl = loadTemplateFromDisk(id)
    const { slides, theme } = await buildNativeVectorDeck({
      templateId: id,
      templateData: tpl,
      outline: MULTI_SECTION_OUTLINE,
      brandKit,
    })

    assert.equal(theme.backgroundColor.toLowerCase(), '#0f172a')
    assert.equal(theme.themeColors[0].toLowerCase(), '#7c3aed')
    assert.equal(theme.themeColors[1].toLowerCase(), '#f59e0b')
    assert.equal(theme.fontName, 'Inter')

    for (let i = 0; i < slides.length; i++) {
      assert.equal(
        tinycolor(slides[i].background?.color || '').toHexString().toLowerCase(),
        '#0f172a',
        `${id} slide ${i} should adopt Brand Kit background`,
      )
      assert.ok(
        slides[i].elements.some((el) => el.name === 'brand-kit-footer'),
        `${id} slide ${i} should receive brand-kit footer`,
      )
    }

    const stats = collectDeckTextStats(slides)
    assert.ok(stats.minFontPx >= 14, `${id} Brand Kit deck minFontPx must be >= 14`)
    assert.equal(CJK_RE.test(JSON.stringify(slides)), false, `${id} Brand Kit deck must contain 0 CJK`)
  }
})

test('every text and shape-text element across all 8 curated tpl_01..tpl_08 decks meets WCAG >= 4.5 over composited surfaces', async () => {
  for (const id of FEATURED_IDS) {
    const tpl = loadTemplateFromDisk(id)
    const { slides, theme } = await buildNativeVectorDeck({
      templateId: id,
      templateData: tpl,
      outline: MULTI_SECTION_OUTLINE,
    })
    assertDeckWcagContrast(slides, theme, `${id} default`)
  }

  // Also explicitly verify tpl_01 crimson banner cover/contents and tpl_07 sand panel content slides
  const tpl07 = loadTemplateFromDisk('tpl_07')
  const deck07 = await buildNativeVectorDeck({
    templateId: 'tpl_07',
    templateData: tpl07,
    outline: {
      title: 'Sand Panel Contrast Check',
      includeContents: true,
      includeClosing: true,
      slides: [
        {
          title: 'Two-Item Sand Panel',
          layout: 'native',
          items: [
            { heading: 'Signal One', body: 'Verified contrast over translucent sand panel.' },
            { heading: 'Signal Two', body: 'Dark ink must be selected over alpha-blended sand.' },
          ],
        },
        {
          title: 'Three-Item Sand Panel',
          layout: 'native',
          items: [
            { heading: 'Pillar A', body: 'First sand card detail.' },
            { heading: 'Pillar B', body: 'Second sand card detail.' },
            { heading: 'Pillar C', body: 'Third sand card detail.' },
          ],
        },
      ],
    },
  })
  assertDeckWcagContrast(deck07.slides, deck07.theme, 'tpl_07 native sand panels')

  // Explicitly verify tpl_01 crimson translucent banner slides (contents/cover)
  const tpl01 = loadTemplateFromDisk('tpl_01')
  const deck01 = await buildNativeVectorDeck({
    templateId: 'tpl_01',
    templateData: tpl01,
    outline: {
      title: 'Crimson Banner Contrast Check',
      subtitle: 'Subtitle over crimson accent',
      includeContents: true,
      includeClosing: true,
      closingTitle: 'Closing',
      closingSubtitle: 'Thank you for attending',
      sections: [
        { title: 'Alpha', slides: [{ title: 'One', items: [{ heading: 'A', body: 'B' }, { heading: 'C', body: 'D' }] }] },
        { title: 'Beta', slides: [{ title: 'Two', items: [{ heading: 'E', body: 'F' }, { heading: 'G', body: 'H' }] }] },
      ],
    },
  })
  assertDeckWcagContrast(deck01.slides, deck01.theme, 'tpl_01 crimson banner')
})

test('1-item content slides on tpl_06 and tpl_07 never emit Column Two placeholder text', async () => {
  for (const id of ['tpl_06', 'tpl_07']) {
    const tpl = loadTemplateFromDisk(id)
    const { slides, theme } = await buildNativeVectorDeck({
      templateId: id,
      templateData: tpl,
      outline: {
        title: 'Single Point Deck',
        includeContents: false,
        includeClosing: false,
        slides: [
          {
            title: 'Single Core Assertion',
            layout: 'native',
            items: [
              { heading: 'Primary Thesis', body: 'Focus all engineering capacity on core reliability in H1.' },
            ],
          },
          {
            title: 'Second Single Assertion',
            items: [
              { heading: 'Secondary Thesis', body: 'Automate release gates before regional expansion.' },
            ],
          },
        ],
      },
    })

    const serialized = JSON.stringify(slides)
    assert.equal(serialized.includes('Column Two'), false, `${id} 1-item slide must not emit "Column Two" placeholder`)
    assert.ok(serialized.includes('Primary Thesis'), `${id} should keep first single item`)
    assert.ok(serialized.includes('Secondary Thesis'), `${id} should keep second single item`)
    assertDeckWcagContrast(slides, theme, `${id} 1-item`)
  }
})

test('dark Brand Kit (#0f172a) on tpl_05 and tpl_08 removes white/bright-blue gradient cards and keeps WCAG >= 4.5', async () => {
  const darkKit = {
    name: 'Nocturne Labs',
    primaryColor: '#7c3aed',
    accentColor: '#f59e0b',
    backgroundColor: '#0f172a',
    textColor: '#f8fafc',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    footerText: 'Nocturne Labs Confidential',
  }

  for (const id of ['tpl_05', 'tpl_08']) {
    const tpl = loadTemplateFromDisk(id)
    const { slides, theme } = await buildNativeVectorDeck({
      templateId: id,
      templateData: tpl,
      outline: MULTI_SECTION_OUTLINE,
      brandKit: darkKit,
    })

    assertDeckWcagContrast(slides, theme, `${id} dark Brand Kit`)

    for (let si = 0; si < slides.length; si++) {
      for (const el of slides[si].elements) {
        if (el.type !== 'shape') continue
        const isLargeCard = el.width >= 150 && el.height >= 50
        if (!isLargeCard) continue
        const op = typeof el.opacity === 'number' ? el.opacity : 1
        if (op < 0.15) continue

        if (el.fill) {
          const tc = tinycolor(el.fill)
          if (tc.isValid() && tc.getAlpha() >= 0.5) {
            const lum = tc.getLuminance()
            const hsl = tc.toHsl()
            const isBrightWhite = lum >= 0.65
            const isLegacyBlue = hsl.s >= 0.25 && hsl.h >= 185 && hsl.h <= 230 && lum >= 0.25
            assert.equal(
              isBrightWhite,
              false,
              `${id} slide[${si}] large shape fill ${el.fill} must not remain bright white on dark Brand Kit`,
            )
            assert.equal(
              isLegacyBlue,
              false,
              `${id} slide[${si}] large shape fill ${el.fill} must not remain legacy bright blue on dark Brand Kit`,
            )
          }
        }
        if (el.gradient?.colors?.length) {
          for (const stop of el.gradient.colors) {
            const tc = tinycolor(stop.color)
            if (!tc.isValid() || tc.getAlpha() < 0.5) continue
            const lum = tc.getLuminance()
            const hsl = tc.toHsl()
            const isBrightWhite = lum >= 0.65
            const isLegacyBlue = hsl.s >= 0.25 && hsl.h >= 185 && hsl.h <= 230 && lum >= 0.25
            assert.equal(
              isBrightWhite,
              false,
              `${id} slide[${si}] gradient stop ${stop.color} must not remain bright white on dark Brand Kit`,
            )
            assert.equal(
              isLegacyBlue,
              false,
              `${id} slide[${si}] gradient stop ${stop.color} must not remain legacy bright blue on dark Brand Kit`,
            )
          }
        }
      }
    }
  }
})

test('tpl_02 transition subtitle and tpl_01/tpl_03/tpl_06 closing subtitles are preserved', async () => {
  const customOutline = {
    ...MULTI_SECTION_OUTLINE,
    closingSubtitle: 'Contact strategy@acme.test for next steps',
  }
  const tpl02 = loadTemplateFromDisk('tpl_02')
  const deck02 = await buildNativeVectorDeck({
    templateId: 'tpl_02',
    templateData: tpl02,
    outline: customOutline,
  })
  // slide[2] is transition 1, slide[5] is transition 2
  assert.ok(
    JSON.stringify(deck02.slides[2]).includes('Regional demand and adoption signals'),
    'tpl_02 transition 1 must preserve section subtitle',
  )
  assert.ok(
    JSON.stringify(deck02.slides[5]).includes('Delivery milestones across engineering and GTM'),
    'tpl_02 transition 2 must preserve section subtitle',
  )

  for (const id of ['tpl_01', 'tpl_03', 'tpl_06']) {
    const tpl = loadTemplateFromDisk(id)
    const { slides, theme } = await buildNativeVectorDeck({
      templateId: id,
      templateData: tpl,
      outline: customOutline,
    })
    const endSlideJson = JSON.stringify(slides[slides.length - 1])
    assert.ok(
      endSlideJson.includes('Contact strategy@acme.test for next steps'),
      `${id} closing slide must preserve closingSubtitle`,
    )
    assertDeckWcagContrast(slides, theme, `${id} custom closing`)
  }
})

test('explicit layout: native with 5 items preserves all 5 items without dropping any', async () => {
  const fiveItems = [
    { heading: 'Item One', body: 'Detail alpha' },
    { heading: 'Item Two', body: 'Detail beta' },
    { heading: 'Item Three', body: 'Detail gamma' },
    { heading: 'Item Four', body: 'Detail delta' },
    { heading: 'Item Five', body: 'Detail epsilon' },
  ]
  for (const id of ['tpl_01', 'tpl_05', 'tpl_08']) {
    const tpl = loadTemplateFromDisk(id)
    const { slides, theme } = await buildNativeVectorDeck({
      templateId: id,
      templateData: tpl,
      outline: {
        title: 'Five-Item Native Test',
        includeContents: false,
        includeClosing: false,
        slides: [
          {
            title: 'Five Priorities',
            layout: 'native',
            items: fiveItems,
          },
        ],
      },
    })
    const contentSlideJson = JSON.stringify(slides[1])
    for (const item of fiveItems) {
      assert.ok(
        contentSlideJson.includes(item.heading),
        `${id} explicit layout:native with 5 items must keep "${item.heading}"`,
      )
      assert.ok(
        contentSlideJson.includes(item.body),
        `${id} explicit layout:native with 5 items must keep "${item.body}"`,
      )
    }
    assertDeckWcagContrast(slides, theme, `${id} 5-item native`)
  }
})
