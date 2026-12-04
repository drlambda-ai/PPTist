// Builds the 8 curated photo-rich featured templates (tpl_01..tpl_08) cleanly derived from
// public/mocks/template_1.json..template_8.json (never modifying the upstream files).
//
//   node tools/templates/build_featured.mjs            -> writes public/mocks/gen/tpl_01..08.json
//   node tools/templates/build_featured.mjs --check    -> validates without writing
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const MOCKS_DIR = path.resolve(__dirname, '../../public/mocks')
const OUT_DIR = path.join(MOCKS_DIR, 'gen')

export const FEATURED_SPECS = [
  {
    id: 'tpl_01',
    source: 'template_1.json',
    preferredCoverIndex: 2,
    name: 'Crimson Editorial',
    mood: 'editorial',
    category: 'editorial',
    dark: false,
    palette: 'Crimson & Ivory',
    motif: 'photo-editorial',
    fonts: ['Playfair Display', 'Inter'],
    colors: { bg: '#ffffff', surface: '#f8f4f4', primary: '#9b0000', accent: '#c92a2a', text: '#262626' },
    cover: 'Strategic Growth Plan',
    sub: 'Executive roadmap, market expansion, and quarterly priorities',
  },
  {
    id: 'tpl_02',
    source: 'template_2.json',
    preferredCoverIndex: 3,
    name: 'Urban Teal',
    mood: 'executive',
    category: 'executive',
    dark: false,
    palette: 'Urban Teal',
    motif: 'photo-corporate',
    fonts: ['Plus Jakarta Sans', 'Inter'],
    colors: { bg: '#ffffff', surface: '#f0f8fa', primary: '#47acc5', accent: '#1e6f84', text: '#1f2937' },
    cover: 'Annual Business Review',
    sub: 'Performance highlights, team milestones, and next-year strategy',
  },
  {
    id: 'tpl_03',
    source: 'template_3.json',
    preferredCoverIndex: 0,
    name: 'Smart Geometry',
    mood: 'minimal',
    category: 'minimal',
    dark: false,
    palette: 'Slate Plum',
    motif: 'photo-geometric',
    fonts: ['Space Grotesk', 'Inter'],
    colors: { bg: '#ffffff', surface: '#f5f3f7', primary: '#60546f', accent: '#8b7ca0', text: '#262626' },
    cover: 'Product Architecture Brief',
    sub: 'Systems design, operating principles, and delivery plan',
  },
  {
    id: 'tpl_04',
    source: 'template_4.json',
    preferredCoverIndex: 0,
    name: 'Soft Morandi',
    mood: 'editorial',
    category: 'editorial',
    dark: false,
    palette: 'Sage & Terracotta',
    motif: 'photo-studio',
    fonts: ['DM Serif Display', 'DM Sans'],
    colors: { bg: '#ffffff', surface: '#f6f7f5', primary: '#80937d', accent: '#d7a89a', text: '#2b2d2a' },
    cover: 'Brand & Creative Direction',
    sub: 'Visual identity, audience insights, and campaign narrative',
  },
  {
    id: 'tpl_05',
    source: 'template_5.json',
    preferredCoverIndex: 0,
    name: 'Emerald Botanical',
    mood: 'creative',
    category: 'creative',
    dark: false,
    palette: 'Emerald Fresh',
    motif: 'photo-botanical',
    fonts: ['Lora', 'Source Sans 3'],
    colors: { bg: '#f4f4f4', surface: '#ffffff', primary: '#00af57', accent: '#047857', text: '#1f2937' },
    cover: 'Sustainability Impact Report',
    sub: 'Environmental initiatives, measurable goals, and community outcomes',
  },
  {
    id: 'tpl_06',
    source: 'template_6.json',
    preferredCoverIndex: 0,
    name: 'Warm Vintage',
    mood: 'dark',
    category: 'dark',
    dark: true,
    palette: 'Espresso & Gold',
    motif: 'photo-vintage',
    fonts: ['Playfair Display', 'Lato'],
    colors: { bg: '#492d22', surface: '#5c3a2c', primary: '#fbd26a', accent: '#e5a93c', text: '#fef9ef' },
    cover: 'Founder Pitch Deck',
    sub: 'Category vision, customer traction, and growth thesis',
  },
  {
    id: 'tpl_07',
    source: 'template_7.json',
    preferredCoverIndex: 0,
    darkContentOnly: true,
    name: 'Prussian Executive',
    mood: 'executive',
    category: 'executive',
    dark: true,
    palette: 'Prussian Navy & Sand',
    motif: 'photo-executive',
    fonts: ['Montserrat', 'Inter'],
    colors: { bg: '#003153', surface: '#0a4169', primary: '#e3c79f', accent: '#f0d8b6', text: '#f8fafc' },
    cover: 'Q4 Board Presentation',
    sub: 'Financial overview, strategic bets, and operational KPIs',
  },
  {
    id: 'tpl_08',
    source: 'template_8.json',
    preferredCoverIndex: 0,
    name: 'Sky Horizon',
    mood: 'minimal',
    category: 'minimal',
    dark: false,
    palette: 'Sky Blue',
    motif: 'photo-horizon',
    fonts: ['Plus Jakarta Sans', 'Source Sans 3'],
    colors: { bg: '#ffffff', surface: '#f0f7fd', primary: '#5da6e8', accent: '#284870', text: '#284870' },
    cover: 'Cloud Platform Overview',
    sub: 'Customer workflows, adoption metrics, and upcoming releases',
  },
]

const CJK_RE = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/
const CJK_FONT_NAMES = [
  'SourceHanSerif',
  'SourceHanSans',
  'LXGWWenKai',
  'ZhuQueFangSong',
  'WenDingPLKaiTi',
  'WenDingPLSongTi',
  'LXGWNeoZhiSong',
  'LXGWNeoXiHei',
  'AlibabaPuHuiTi',
  'DeYiHei',
  'MiSans',
  'Microsoft Yahei',
  'SimSun',
  'SimHei',
]

const DROP_META_MARKERS = ['演讲人', '汇报人', '日期：', '时间：', '商务汇报', '欢迎观看']
const GRATITUDE_MARKERS = ['谢谢聆听', '感谢观看', '感谢你的观看', '感谢您的观看', '感谢倾听', '感谢聆听']

const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const stripHtml = (html) =>
  String(html || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()

const extractStyleInfo = (html) => {
  const s = String(html || '')
  const alignMatch = s.match(/text-align:\s*(left|center|right|justify)/i)
  const sizeMatch = s.match(/font-size:\s*([\d.]+)px/i)
  const colorMatches = [...s.matchAll(/(?:^|[;\s"])color:\s*([^;"]+)/gi)]
  const color = colorMatches.length ? colorMatches[0][1].trim() : ''
  const bold = /<(strong|b)\b/i.test(s)
  const italic = /<(em|i)\b/i.test(s)
  return {
    align: alignMatch ? alignMatch[1].toLowerCase() : '',
    size: sizeMatch ? Number(sizeMatch[1]) : 0,
    color,
    bold,
    italic,
  }
}

const buildStyledHtml = (html, nextText, font, overrideSize = 0) => {
  const info = extractStyleInfo(html)
  const finalSize = overrideSize > 0 ? overrideSize : info.size
  const pStyle = info.align ? ` style="text-align: ${info.align};"` : ''
  const spanParts = []
  if (finalSize > 0) spanParts.push(`font-size: ${Math.round(finalSize * 10) / 10}px`)
  if (info.color) spanParts.push(`color: ${info.color}`)
  if (font) spanParts.push(`font-family: ${font}`)
  let inner = escHtml(nextText)
  if (info.bold) inner = `<strong>${inner}</strong>`
  if (info.italic) inner = `<em>${inner}</em>`
  return `<p${pStyle}><span style="${spanParts.join('; ')};">${inner}</span></p>`
}

const replaceInlineFonts = (html, font) => {
  if (!html) return html
  let out = String(html).replace(/font-family:\s*[^;"]+/gi, `font-family: ${font}`)
  // Strip any leftover ProseMirror selection attributes from upstream mocks
  out = out.replace(/\s+class="ProseMirror-selectednode"/g, '').replace(/\s+draggable="true"/g, '')
  return out
}

const isHeadingRole = (role, plain) => {
  if (role === 'title' || role === 'itemTitle' || role === 'partNumber' || role === 'itemNumber') return true
  const upper = plain.toUpperCase()
  if (
    upper === 'CONTENTS' ||
    upper === 'CONTENT' ||
    upper === 'ONTENT' ||
    upper === 'ONTENTS' ||
    upper === 'C' ||
    upper === 'PART' ||
    upper === 'PART.' ||
    upper === 'CHAPTER' ||
    upper === 'SECTION' ||
    upper === 'THANKS' ||
    upper === '-THANKS-' ||
    upper === 'THANK YOU'
  ) {
    return true
  }
  return false
}

const isLightBackgroundColor = (color) => {
  const s = String(color || '').trim().toLowerCase()
  if (!s) return true
  if (s === '#fff' || s === '#ffffff') return true
  const m = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/)
  if (m) {
    const lum = (Number(m[1]) * 299 + Number(m[2]) * 587 + Number(m[3]) * 114) / 1000
    return lum > 180
  }
  if (s.startsWith('#') && s.length === 7) {
    const r = parseInt(s.slice(1, 3), 16)
    const g = parseInt(s.slice(3, 5), 16)
    const b = parseInt(s.slice(5, 7), 16)
    return (r * 299 + g * 587 + b * 114) / 1000 > 180
  }
  return false
}

const containsAny = (text, list) => list.some((needle) => text.includes(needle))

const isEnglishContentsLabel = (plain) => {
  const u = plain.trim().toUpperCase()
  return u === 'CONTENTS' || u === 'CONTENT' || u === 'ONTENT' || u === 'ONTENTS'
}

const isContentsPlaceholderItem = (plain) => {
  const t = plain.trim()
  return t.startsWith('目录项') || t.startsWith('项目') || t === '在此输入标题'
}

const isSimpleNumeric = (plain) => /^\d{1,2}$/.test(plain.trim())

const getElHtml = (el) => (el.type === 'text' ? el.content || '' : el.type === 'shape' ? el.text?.content || '' : '')

const getElType = (el) => {
  if (el.type === 'text') return el.textType || ''
  if (el.type === 'shape' && el.text) return el.text.type || ''
  return ''
}

const setElType = (el, role) => {
  if (el.type === 'text') el.textType = role
  else if (el.type === 'shape' && el.text) el.text.type = role
}

const setElText = (el, nextText, font, overrideSize = 0) => {
  if (el.type === 'text') {
    el.content = buildStyledHtml(el.content, nextText, font, overrideSize)
    el.defaultFontName = font
  } else if (el.type === 'shape' && el.text) {
    el.text.content = buildStyledHtml(el.text.content, nextText, font, overrideSize)
    el.text.defaultFontName = font
  }
}

const fitCoverTitleSize = (el, text) => {
  const info = extractStyleInfo(getElHtml(el))
  const curSize = info.size || 48
  const boxW = Number(el.width) || 640
  const estWidth = text.length * curSize * 0.62
  if (estWidth <= boxW * 0.94) return 0
  return Math.max(32, Math.floor((boxW * 0.92) / (text.length * 0.62)))
}

const normalizeElFontOnly = (el, font) => {
  if (el.type === 'text') {
    el.defaultFontName = font
    el.content = replaceInlineFonts(el.content, font)
  } else if (el.type === 'shape' && el.text) {
    el.text.defaultFontName = font
    el.text.content = replaceInlineFonts(el.text.content, font)
  }
}

const normalizeSlideBackground = (slide, spec) => {
  if (!slide.background) return
  if (slide.background.type === 'solid' && !slide.background.gradient) {
    // Normalize rgb/rgba dark or tinted slide bg to exact canonical hex from spec
    if (spec.dark && !isLightBackgroundColor(slide.background.color)) {
      slide.background.color = spec.colors.bg
    } else if (spec.colors.bg !== '#ffffff' && String(slide.background.color || '').replace(/\s+/g, '') === 'rgba(244,244,244,1)') {
      slide.background.color = spec.colors.bg
    }
  }
}

const cleanSlide = (slide, spec) => {
  const [headingFont, bodyFont] = spec.fonts
  normalizeSlideBackground(slide, spec)

  const slideType = slide.type || ''
  const elements = slide.elements || []

  // Pre-scan helpers
  const hasEnglishContents = slideType === 'contents' && elements.some((el) => isEnglishContentsLabel(stripHtml(getElHtml(el))))
  const hasPartNumberText = slideType === 'transition' && elements.some((el) => el.type === 'text' && el.textType === 'partNumber')
  const hasContentTitle = slideType === 'content' && elements.some((el) => getElType(el) === 'title')

  // For end slides, locate the primary title vertical position so we can cleanly handle secondary THANKS blocks
  let endPrimaryTop = null
  if (slideType === 'end') {
    const primaryCandidate = elements.find((el) => {
      if (el.type !== 'text') return false
      const p = stripHtml(el.content)
      return el.textType === 'title' || containsAny(p, GRATITUDE_MARKERS)
    })
    if (primaryCandidate) endPrimaryTop = primaryCandidate.top
  }

  const nextElements = []

  for (const el of elements) {
    const hasTextPayload = el.type === 'text' || (el.type === 'shape' && el.text && typeof el.text.content === 'string')
    if (!hasTextPayload) {
      nextElements.push(el)
      continue
    }

    const html = getElHtml(el)
    const plain = stripHtml(html)
    const role = getElType(el)

    // 1. COVER SLIDES
    if (slideType === 'cover') {
      if (role === 'title') {
        setElText(el, spec.cover, headingFont, fitCoverTitleSize(el, spec.cover))
        nextElements.push(el)
        continue
      }
      if (role === 'content' || role === 'subtitle') {
        setElText(el, spec.sub, bodyFont)
        nextElements.push(el)
        continue
      }
      if (!role && containsAny(plain, DROP_META_MARKERS)) {
        continue // drop presenter / date / generic Chinese metadata tags
      }
      normalizeElFontOnly(el, isHeadingRole(role, plain) ? headingFont : bodyFont)
      nextElements.push(el)
      continue
    }

    // 2. CONTENTS SLIDES
    if (slideType === 'contents') {
      if (!role && plain.includes('目录') && plain.toUpperCase().includes('CONTENT')) {
        setElText(el, 'CONTENTS', headingFont)
        nextElements.push(el)
        continue
      }
      if (!role && plain === '目录') {
        if (hasEnglishContents) continue // drop duplicate Chinese 目录 label
        setElText(el, 'CONTENTS', headingFont)
        nextElements.push(el)
        continue
      }
      if (role === 'item' || (!role && isContentsPlaceholderItem(plain))) {
        setElType(el, 'item')
        setElText(el, 'Section Title', bodyFont)
        nextElements.push(el)
        continue
      }
      if (role === 'itemNumber') {
        normalizeElFontOnly(el, headingFont)
        nextElements.push(el)
        continue
      }
      normalizeElFontOnly(el, isHeadingRole(role, plain) ? headingFont : bodyFont)
      nextElements.push(el)
      continue
    }

    // 3. TRANSITION SLIDES
    if (slideType === 'transition') {
      if (el.type === 'shape' && !hasPartNumberText && (role === 'partNumber' || isSimpleNumeric(plain))) {
        setElType(el, 'partNumber')
        normalizeElFontOnly(el, headingFont)
        nextElements.push(el)
        continue
      }
      if (el.type === 'shape' && (role === 'title' || plain === '过渡页标题')) {
        setElType(el, 'title')
        setElText(el, 'Section Overview', headingFont)
        nextElements.push(el)
        continue
      }
      if (role === 'title') {
        setElText(el, 'Section Title', headingFont)
        nextElements.push(el)
        continue
      }
      if (role === 'content' || role === 'subtitle') {
        setElText(el, 'Key themes and objectives for this section', bodyFont)
        nextElements.push(el)
        continue
      }
      if (!role && plain.toUpperCase() === 'TABLE OFPART.') {
        setElText(el, 'SECTION', headingFont)
        nextElements.push(el)
        continue
      }
      normalizeElFontOnly(el, isHeadingRole(role, plain) ? headingFont : bodyFont)
      nextElements.push(el)
      continue
    }

    // 4. CONTENT SLIDES
    if (slideType === 'content') {
      if (role === 'title' || (!role && !hasContentTitle && plain === '在此输入标题')) {
        setElType(el, 'title')
        setElText(el, 'Slide Title', headingFont)
        nextElements.push(el)
        continue
      }
      if (role === 'itemTitle' || (el.type === 'shape' && plain === '内容项标题')) {
        setElType(el, 'itemTitle')
        setElText(el, 'Key Point', headingFont)
        nextElements.push(el)
        continue
      }
      if (role === 'item' || role === 'content') {
        setElText(el, 'Concise supporting detail and key takeaway.', bodyFont)
        nextElements.push(el)
        continue
      }
      normalizeElFontOnly(el, isHeadingRole(role, plain) ? headingFont : bodyFont)
      nextElements.push(el)
      continue
    }

    // 5. END SLIDES
    if (slideType === 'end') {
      if (!role && containsAny(plain, DROP_META_MARKERS)) {
        continue
      }
      if ((role === 'content' || role === 'subtitle') && containsAny(plain, DROP_META_MARKERS)) {
        setElText(el, 'Questions & Discussion', bodyFont)
        nextElements.push(el)
        continue
      }
      // Slides where English THANK YOU / THANKS is already tagged title and Chinese gratitude is tagged content
      if ((role === 'content' || role === 'subtitle') && containsAny(plain, GRATITUDE_MARKERS)) {
        setElText(el, 'Questions & Discussion', bodyFont)
        nextElements.push(el)
        continue
      }
      if (role === 'title') {
        setElText(el, 'Thank You', headingFont)
        nextElements.push(el)
        continue
      }
      if (!role && containsAny(plain, GRATITUDE_MARKERS)) {
        setElType(el, 'title')
        setElText(el, 'Thank You', headingFont)
        nextElements.push(el)
        continue
      }
      const upper = plain.toUpperCase()
      if ((role === 'content' || role === 'subtitle') && (upper === 'THANKS' || upper === '-THANKS-')) {
        setElText(el, 'Questions & Discussion', bodyFont)
        nextElements.push(el)
        continue
      }
      // Untyped THANKS / -THANKS- below the main Thank You title becomes the closing subtitle slot
      if (
        el.type === 'text' &&
        !role &&
        (upper === 'THANKS' || upper === '-THANKS-') &&
        endPrimaryTop !== null &&
        el.top > endPrimaryTop + 40
      ) {
        setElType(el, 'content')
        setElText(el, 'Questions & Discussion', bodyFont)
        nextElements.push(el)
        continue
      }
      normalizeElFontOnly(el, isHeadingRole(role, plain) ? headingFont : bodyFont)
      nextElements.push(el)
      continue
    }

    // Fallback for any other slide type
    normalizeElFontOnly(el, isHeadingRole(role, plain) ? headingFont : bodyFont)
    nextElements.push(el)
  }

  slide.elements = nextElements
  return slide
}

const findFirstCjk = (obj, trail = 'root') => {
  if (typeof obj === 'string') {
    if (CJK_RE.test(obj)) return { path: trail, sample: obj.slice(0, 80) }
    return null
  }
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      const hit = findFirstCjk(obj[i], `${trail}[${i}]`)
      if (hit) return hit
    }
    return null
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      const hit = findFirstCjk(v, `${trail}.${k}`)
      if (hit) return hit
    }
  }
  return null
}

const verifyFeaturedTemplate = (spec, tpl) => {
  const errs = []
  const cjk = findFirstCjk(tpl)
  if (cjk) errs.push(`CJK remained at ${cjk.path}: "${cjk.sample}"`)

  const raw = JSON.stringify(tpl)
  for (const badFont of CJK_FONT_NAMES) {
    if (raw.includes(badFont)) errs.push(`Chinese font "${badFont}" remained`)
  }

  const countRole = (sl, role) => sl.elements.filter((el) => getElType(el) === role).length
  const hasSlide = (type, pred) => tpl.slides.some((sl) => sl.type === type && pred(sl))

  if (!hasSlide('cover', (sl) => countRole(sl, 'title') >= 1 && countRole(sl, 'content') >= 1)) {
    errs.push('missing cover with title + content')
  }
  if (!hasSlide('contents', (sl) => countRole(sl, 'item') >= 2)) {
    errs.push('missing contents slide with items')
  }
  if (!hasSlide('transition', (sl) => countRole(sl, 'title') >= 1 && countRole(sl, 'partNumber') >= 1)) {
    errs.push('missing transition slide with title + partNumber')
  }
  if (!hasSlide('end', (sl) => countRole(sl, 'title') >= 1)) {
    errs.push('missing end slide with title')
  }
  for (const n of [2, 3, 4]) {
    if (!hasSlide('content', (sl) => countRole(sl, 'item') === n)) {
      errs.push(`missing content slide with ${n} items`)
    }
  }
  if (spec.dark) {
    const lightSlides = tpl.slides.filter(
      (sl) => sl.background?.type === 'solid' && isLightBackgroundColor(sl.background.color),
    )
    if (lightSlides.length) {
      errs.push(`${lightSlides.length} light-background slides remain on dark template`)
    }
  }
  return errs
}

export function buildFeaturedTemplates(options = {}) {
  const { write = true, outDir = OUT_DIR } = options
  if (write) fs.mkdirSync(outDir, { recursive: true })

  const metadata = []
  const failures = []

  for (const spec of FEATURED_SPECS) {
    const srcPath = path.join(MOCKS_DIR, spec.source)
    const raw = JSON.parse(fs.readFileSync(srcPath, 'utf8'))
    const [, bodyFont] = spec.fonts

    let slides = raw.slides.map((sl) => JSON.parse(JSON.stringify(sl)))

    // Promote preferred photo cover slide to index 0 while preserving all cover variants
    if (spec.preferredCoverIndex && spec.preferredCoverIndex > 0 && slides[spec.preferredCoverIndex]?.type === 'cover') {
      const [chosen] = slides.splice(spec.preferredCoverIndex, 1)
      slides.unshift(chosen)
    }

    // For dark templates with mixed light content slides (tpl_07), retain only cohesive dark content slides
    if (spec.darkContentOnly) {
      slides = slides.filter(
        (sl) => !(sl.type === 'content' && sl.background?.type === 'solid' && isLightBackgroundColor(sl.background.color)),
      )
    }

    slides = slides.map((sl) => cleanSlide(sl, spec))

    const out = {
      title: spec.name,
      width: raw.width || 1000,
      height: raw.height || 562.5,
      theme: {
        themeColors: [spec.colors.primary, spec.colors.accent],
        fontColor: spec.colors.text,
        fontName: bodyFont,
        backgroundColor: spec.colors.bg,
        shadow: raw.theme?.shadow || { h: 3, v: 3, blur: 2, color: '#808080' },
        outline: raw.theme?.outline || { width: 2, color: '#525252', style: 'solid' },
      },
      slides,
    }

    const errs = verifyFeaturedTemplate(spec, out)
    if (errs.length) {
      failures.push({ id: spec.id, name: spec.name, errs })
      continue
    }

    if (write) {
      fs.writeFileSync(path.join(outDir, `${spec.id}.json`), JSON.stringify(out))
    }

    metadata.push({
      id: spec.id,
      name: spec.name,
      featured: true,
      motif: spec.motif,
      palette: spec.palette,
      fonts: spec.fonts,
      dark: Boolean(spec.dark),
      mood: spec.mood,
      category: spec.category,
      colors: { ...spec.colors },
    })
  }

  if (failures.length) {
    const details = failures.map((f) => `- ${f.id} (${f.name}): ${f.errs.join('; ')}`).join('\n')
    throw new Error(`Featured template validation failed:\n${details}`)
  }

  return metadata
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check')
  try {
    const meta = buildFeaturedTemplates({ write: !check })
    console.log(`${meta.length} featured templates ${check ? 'verified' : 'built'} (${meta.map((m) => m.id).join(', ')})`)
  } catch (err) {
    console.error(err.message || err)
    process.exit(1)
  }
}
