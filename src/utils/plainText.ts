// Text and slide-HTML helpers written with string methods. Product code uses no regular expressions (standing rule);
// each helper gives the same result as the pattern it replaced, checked on the text boxes of 300 real saved decks.
import tinycolor from 'tinycolor2'

const isWordChar = (ch: string) => !!ch && ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch === '_')
const isDigit = (ch: string) => !!ch && ch >= '0' && ch <= '9'
const isHexDigit = (ch: string) => !!ch && '0123456789abcdefABCDEF'.includes(ch)
const isSpace = (ch: string) => !!ch && !ch.trim()

/** A CSS property's value in inline styles: the first `name:` (not part of a longer name when `whole`), skipping spaces, up to ; or " */
const propAt = (html: string, name: string, whole: boolean, from = 0) => {
  for (let at = html.indexOf(`${name}:`, from); at >= 0; at = html.indexOf(`${name}:`, at + 1)) {
    if (whole && at > 0 && (html[at - 1] === '-' || isWordChar(html[at - 1]))) continue
    let k = at + name.length + 1
    while (k < html.length && isSpace(html[k])) k++
    return { at, valueAt: k }
  }
  return null
}
const valueEnd = (html: string, k: number, quot = false) => {
  while (k < html.length && html[k] !== ';' && html[k] !== '"') {
    if (quot && html.startsWith('&quot;', k)) k += 6
    else k++
  }
  return k
}

/** the first inline `color:` value (not background-color), as the old /(?<![-\w])color:\s*([^;"]+)/ */
export const cssColorOf = (html: string) => {
  const p = propAt(html, 'color', true)
  if (!p) return ''
  const end = valueEnd(html, p.valueAt)
  return end > p.valueAt ? html.slice(p.valueAt, end) : ''
}
/** every inline `color:` set to `to`, as the old .replace(/(?<![-\w])color:\s*[^;"]+/g, `color: ${to}`) */
export const setCssColor = (html: string, to: string) => {
  let out = '', last = 0
  for (let p = propAt(html, 'color', true); p; p = propAt(html, 'color', true, p.at + 1)) {
    const end = valueEnd(html, p.valueAt)
    if (end === p.valueAt) continue
    out += `${html.slice(last, p.at)}color: ${to}`
    last = end
  }
  return out + html.slice(last)
}
/** the first colour after `color:` that is #rrggbb or rgb()/rgba(), as the old /color:\s*(#[0-9a-fA-F]{6}|rgba?\([^)]*\))/ */
export const titleColorOf = (html: string) => {
  for (let at = html.indexOf('color:'); at >= 0; at = html.indexOf('color:', at + 1)) {
    let k = at + 6
    while (k < html.length && isSpace(html[k])) k++
    if (html[k] === '#' && [...html.slice(k + 1, k + 7)].length === 6 && [...html.slice(k + 1, k + 7)].every(isHexDigit)) return html.slice(k, k + 7)
    for (const f of ['rgba(', 'rgb(']) {
      if (html.startsWith(f, k)) {
        const close = html.indexOf(')', k)
        if (close > 0) return html.slice(k, close + 1)
      }
    }
  }
  return ''
}
/** the first inline font-family value with &quot; kept, as the old /font-family:\s*((?:&quot;|[^;"])+)/ */
export const fontFamilyOf = (html: string) => {
  const p = propAt(html, 'font-family', false)
  if (!p) return ''
  const end = valueEnd(html, p.valueAt, true)
  return end > p.valueAt ? html.slice(p.valueAt, end) : ''
}
/** every inline font-family set to `font`, as the old .replace(/font-family:\s*(?:&quot;|[^;"])*\/g, ...) */
export const setFontFamily = (html: string, font: string) => {
  let out = '', last = 0
  for (let p = propAt(html, 'font-family', false); p; p = propAt(html, 'font-family', false, p.at + 1)) {
    out += `${html.slice(last, p.at)}font-family: ${font}`
    last = valueEnd(html, p.valueAt, true)
  }
  return out + html.slice(last)
}
/** every number run in a string ("rgb(1, 2, 3)" -> [1, 2, 3]) */
export const numbersIn = (t: string) => {
  const out: number[] = []
  let cur = ''
  for (const ch of `${t} `) {
    if (isDigit(ch)) cur += ch
    else if (cur) { out.push(Number(cur)); cur = '' }
  }
  return out
}
/** the first opening tag whose name starts with `name` and is followed by a space or > ("<p ...>", "<span ...>"), or '' */
export const firstTag = (html: string, name: string, exact = false) => {
  for (let at = html.indexOf(`<${name}`); at >= 0; at = html.indexOf(`<${name}`, at + 1)) {
    const next = html[at + name.length + 1]
    if (exact && next !== '>' && !isSpace(next)) continue
    const close = html.indexOf('>', at)
    if (close > 0) return html.slice(at, close + 1)
  }
  return ''
}
/** each <p> or <p ...> gets font-size first in its style (the old <p(\s[^>]*)?> rewrite) */
export const sizeParagraphs = (html: string, px: number) => {
  let out = '', last = 0
  for (let at = html.indexOf('<p'); at >= 0; at = html.indexOf('<p', at + 1)) {
    const next = html[at + 2]
    if (next !== '>' && !isSpace(next)) continue
    const close = html.indexOf('>', at)
    if (close < 0) break
    const attrs = html.slice(at + 2, close)
    const tag = attrs.includes('style="') ? `<p${attrs.replace('style="', `style="font-size: ${px}px; `)}>` : `<p${attrs} style="font-size: ${px}px;">`
    out += html.slice(last, at) + tag
    last = close + 1
  }
  return out + html.slice(last)
}
/** the text after the first opening tag replaced (the old /(<[^/][^>]*>)([^<]+)(<)/ rewrite): the title's own styling, new words */
export const replaceFirstText = (html: string, text: string) => {
  for (let at = html.indexOf('<'); at >= 0; at = html.indexOf('<', at + 1)) {
    if (html[at + 1] === '/' || at + 1 >= html.length) continue
    const close = html.indexOf('>', at + 1)
    if (close < 0) return html
    const next = html.indexOf('<', close + 1)
    if (next > close + 1) return html.slice(0, close + 1) + text + html.slice(next)
  }
  return html
}
/** the first ">  12 <" (1-3 digits between tags) set to the number given (the old />\s*\d{1,3}\s*</ rewrite) */
export const replaceFirstNumber = (html: string, n: number) => {
  for (let at = html.indexOf('>'); at >= 0; at = html.indexOf('>', at + 1)) {
    const next = html.indexOf('<', at + 1)
    if (next < 0) return html
    const inner = html.slice(at + 1, next).trim()
    if (inner.length >= 1 && inner.length <= 3 && [...inner].every(isDigit)) return `${html.slice(0, at)}>${n}<${html.slice(next + 1)}`
  }
  return html
}
/** "&quot;Font Name&quot;" inside HTML written as 'Font Name' (the old /&quot;([^&]*?)&quot;/g rewrite) */
export const quotesToSingle = (html: string) => {
  let out = '', k = 0
  for (let at = html.indexOf('&quot;'); at >= 0; at = html.indexOf('&quot;', k)) {
    const end = html.indexOf('&quot;', at + 6)
    if (end < 0) break
    const inner = html.slice(at + 6, end)
    if (inner.includes('&')) { out += html.slice(k, at + 6); k = at + 6; continue }
    out += `${html.slice(k, at)}'${inner.split('\'').join('\\\'')}'`
    k = end + 6
  }
  return out + html.slice(k)
}
/** HTML comments removed */
export const dropComments = (t: string) => {
  let out = '', k = 0
  for (let at = t.indexOf('<!--'); at >= 0; at = t.indexOf('<!--', k)) {
    const end = t.indexOf('-->', at + 4)
    if (end < 0) break
    out += t.slice(k, at)
    k = end + 3
  }
  return out + t.slice(k)
}
/** the page or slide number a reader's marker line gives: "[page 3]", "[slide 3] ...", "Slide 3:", else 0 */
export const pageMark = (line: string) => {
  const num = (t: string) => (t.length && [...t].every(isDigit) ? Number(t) : 0)
  if (line.startsWith('[page ') && line.endsWith(']')) return num(line.slice(6, -1))
  if (line.startsWith('[slide ')) {
    const close = line.indexOf(']')
    if (close > 7 && (close === line.length - 1 || line[close + 1] === ' ')) return num(line.slice(7, close))
  }
  if (line.startsWith('Slide ') && line.endsWith(':')) return num(line.slice(6, -1))
  return 0
}
/** a line's reader marker removed ("[page 3]", "[slide 3]", "Slide 3:") */
export const dropPageMark = (line: string) => {
  for (const [open, close] of [['[page ', ']'], ['[slide ', ']'], ['Slide ', ':']]) {
    if (!line.startsWith(open)) continue
    const end = line.indexOf(close, open.length)
    if (end > open.length && [...line.slice(open.length, end)].every(isDigit)) return line.slice(end + 1)
  }
  return line
}
const EXPLICIT_SCRIPT_CUE_LABELS = new Set([
  'что говорить', 'текст для выступления', 'текст выступления', 'слова спикера', 'речь спикера',
  'заметки докладчика', 'заметки спикера', 'що говорити', 'текст виступу',
  'speaker notes', 'presenter notes', 'what to say', 'speaking notes', 'notes for speaker',
  '演讲稿', '口播稿', 'was man sagt',
])
const PUNCTUATED_SCRIPT_CUE_LABELS = new Set([
  'script', 'narration', '备注', '讲稿', 'notizen', 'sprechtext',
])
const SLIDE_BRACKET_WORDS = ['slide ', 'слайд ', 'diapositiva ', 'folie ', 'snímek ', 'страница ', 'сторінка ']
const stripBracketSlidePrefix = (line: string): string => {
  const trimmed = line.trimStart()
  if (!trimmed.startsWith('[')) return line
  const close = trimmed.indexOf(']')
  if (close <= 2 || close > 24) return line
  const inside = trimmed.slice(1, close).trim().toLowerCase()
  const hit = SLIDE_BRACKET_WORDS.find(w => inside.startsWith(w))
  if (!hit) return line
  const numPart = inside.slice(hit.length).trim()
  if (!numPart || ![...numPart].every(isDigit)) return line
  let rest = trimmed.slice(close + 1).trimStart()
  if (rest.startsWith(':') || rest.startsWith('-') || rest.startsWith('—')) rest = rest.slice(1).trimStart()
  return rest
}
const isScriptCueLine = (line: string, isFirstNonEmpty: boolean): boolean => {
  const trimmed = line.trim()
  if (!trimmed) return false
  const hasCuePunct = trimmed.endsWith(':') || trimmed.endsWith('：') || (trimmed.startsWith('[') && trimmed.endsWith(']'))
  let s = trimmed.toLowerCase()
  while (s.length && '*_[]()«»"\''.includes(s[0])) s = s.slice(1).trimStart()
  while (s.length && '*_[]()«»"\':：-–—'.includes(s[s.length - 1])) s = s.slice(0, -1).trimEnd()
  if (EXPLICIT_SCRIPT_CUE_LABELS.has(s)) return !isFirstNonEmpty || hasCuePunct
  // Ambiguous single-word headings ("Script", "Narration", "Notizen", "备注") stay intact unless
  // punctuated as a cue header ("Script:", "[Notizen]") and not the slide's opening title.
  if (PUNCTUATED_SCRIPT_CUE_LABELS.has(s)) return !isFirstNonEmpty && hasCuePunct
  return false
}
/** Remove standalone presenter-script cue labels (e.g. "Что говорить:", "Speaker notes:") and bracketed "[Слайд N]" headers from slide text. */
export const stripScriptCueLines = (text: string): string => {
  const raw = String(text || '')
  const out: string[] = []
  let seenContent = false
  for (const r of raw.split('\n')) {
    const line = stripBracketSlidePrefix(r)
    const nonEmpty = !!line.trim()
    if (nonEmpty && isScriptCueLine(line, !seenContent)) continue
    if (nonEmpty) seenContent = true
    if (!nonEmpty && out.length && !out[out.length - 1].trim()) continue
    out.push(line)
  }
  while (out.length && !out[0].trim()) out.shift()
  while (out.length && !out[out.length - 1].trim()) out.pop()
  return out.length ? out.join('\n') : raw.trim()
}
/** the words of a text, split at spaces, slashes and dashes, each with where it starts */
export const wordsAt = (t: string) => {
  const out: { word: string, at: number }[] = []
  let at = -1
  for (let k = 0; k <= t.length; k++) {
    const ch = t[k]
    const breaks = k === t.length || isSpace(ch) || '/-–—'.includes(ch)
    if (!breaks && at < 0) at = k
    if (breaks && at >= 0) { out.push({ word: t.slice(at, k), at }); at = -1 }
  }
  return out
}
/** scripts written without spaces between words (Han, kana, Thai, Lao, Khmer, Myanmar) */
export const hasUnspacedScript = (t: string) => [...t].some((ch) => {
  const c = ch.codePointAt(0)!
  return (c >= 0x3400 && c <= 0x9FFF) || (c >= 0xF900 && c <= 0xFAFF) || (c >= 0x20000 && c <= 0x2FA1F) || (c >= 0x3040 && c <= 0x30FF) || (c >= 0x31F0 && c <= 0x31FF)
    || (c >= 0x0E00 && c <= 0x0EFF) || (c >= 0x1780 && c <= 0x17FF) || (c >= 0x19E0 && c <= 0x19FF) || (c >= 0x1000 && c <= 0x109F) || (c >= 0xA9E0 && c <= 0xA9FF) || (c >= 0xAA60 && c <= 0xAA7F)
})
/** a text split after . ! ? … 。！？ followed by spaces, the old .split(/(?<=[.!?…。！？])\s+/) */
export const sentencesOf = (t: string) => {
  const out: string[] = []
  let from = 0
  for (let k = 1; k < t.length; k++) {
    if (isSpace(t[k]) && '.!?…。！？'.includes(t[k - 1])) {
      out.push(t.slice(from, k))
      while (k < t.length && isSpace(t[k])) k++
      from = k
    }
  }
  out.push(t.slice(from))
  return out
}
/** trailing . ! ? … 。！？ removed */
export const dropEndPunct = (t: string) => {
  let k = t.length
  while (k > 0 && '.!?…。！？'.includes(t[k - 1])) k--
  return t.slice(0, k)
}
/** "<file-content" / "</web-results" / "<deck" / "</file" (any case) written as "&lt;..." / "&lt;/..." so a fence cannot be closed */
export const escapeFenceTags = (t: string) => {
  let out = '', k = 0
  // compared piece by piece: lower-casing the whole text first shifts every position after a letter like "İ"
  for (let at = t.indexOf('<'); at >= 0; at = t.indexOf('<', at + 1)) {
    const slash = t[at + 1] === '/' ? '/' : ''
    const name = slash ? at + 2 : at + 1
    const hit = ['file-content', 'web-results', 'deck', 'file'].find(n => t.slice(name, name + n.length).toLowerCase() === n && !isWordChar(t[name + n.length]))
    if (!hit) continue
    out += `${t.slice(k, at)}&lt;${slash}${t.slice(name, name + hit.length)}`
    k = name + hit.length
  }
  return out + t.slice(k)
}
/** every <...> tag replaced by `by`; an unclosed "<" stays text */
export const stripHtmlTags = (html: string, by = ' '): string => {
  if (!html) return ''
  let out = ''
  for (let k = 0; k < html.length; k++) {
    const close = html[k] === '<' ? html.indexOf('>', k + 1) : -1
    if (close > k + 1) {
      out += by
      k = close
    }
    else out += html[k]
  }
  return out
}
const htmlEntityEnd = (s: string, at: number): number => {
  if (s[at] !== '&') return -1
  let k = at + 1
  if (s[k] === '#') k++
  const start = k
  while (k < s.length && k - start < 10 && isWordChar(s[k])) k++
  return k > start && s[k] === ';' ? k + 1 : -1
}
const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  copy: '©',
  reg: '®',
  trade: '™',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
  middot: '·',
  times: '×',
  divide: '÷',
  plusmn: '±',
  deg: '°',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  sect: '§',
  para: '¶',
  laquo: '«',
  raquo: '»',
}
let entityTextarea: HTMLTextAreaElement | null | undefined
const decodeNamedBrowserEntity = (token: string): string | null => {
  if (entityTextarea === undefined) {
    entityTextarea = typeof document !== 'undefined' ? document.createElement('textarea') : null
  }
  if (!entityTextarea) return null
  const raw = `&${token};`
  entityTextarea.innerHTML = raw
  const decoded = entityTextarea.value
  return decoded && decoded !== raw ? (decoded === '\u00A0' ? ' ' : decoded) : null
}
/** Single-pass HTML entity decoder (named + decimal/hex numeric entities); never double-decodes `&amp;lt;`. */
export const decodeHtmlEntities = (s: string): string => {
  if (!s || !s.includes('&')) return s || ''
  let out = '', last = 0
  for (let at = s.indexOf('&'); at >= 0; at = s.indexOf('&', at + 1)) {
    const end = htmlEntityEnd(s, at)
    if (end < 0) continue
    const token = s.slice(at + 1, end - 1)
    let decoded: string | null = null
    if (token.startsWith('#')) {
      const hex = token[1] === 'x' || token[1] === 'X'
      const digits = hex ? token.slice(2) : token.slice(1)
      if (digits.length > 0 && [...digits].every(ch => (hex ? '0123456789abcdefABCDEF' : '0123456789').includes(ch))) {
        const cp = parseInt(digits, hex ? 16 : 10)
        if (cp > 0 && cp <= 0x10FFFF && !(cp >= 0xD800 && cp <= 0xDFFF)) {
          decoded = cp === 0xA0 ? ' ' : String.fromCodePoint(cp)
        }
      }
    }
    else {
      decoded = NAMED_HTML_ENTITIES[token.toLowerCase()] ?? decodeNamedBrowserEntity(token)
    }
    if (decoded === null) continue
    out += s.slice(last, at) + decoded
    last = end
    at = end - 1
  }
  return last ? out + s.slice(last) : s
}
interface CssDecl {
  raw: string
  name: string
  nameLower: string
  value: string
  hasSemicolon: boolean
}
const splitCssDecls = (style: string): CssDecl[] => {
  const decls: CssDecl[] = []
  let start = 0
  let parenDepth = 0
  let quote = ''
  const pushSlice = (end: number, hasSemicolon: boolean) => {
    const raw = style.slice(start, end)
    if (!raw.trim()) return
    const colon = raw.indexOf(':')
    if (colon < 0) {
      decls.push({ raw, name: '', nameLower: '', value: '', hasSemicolon })
      return
    }
    const name = raw.slice(0, colon).trim()
    const value = raw.slice(colon + 1).trim()
    decls.push({ raw, name, nameLower: name.toLowerCase(), value, hasSemicolon })
  }
  for (let k = 0; k < style.length; k++) {
    const ch = style[k]
    if (ch === '&') {
      const entityEnd = htmlEntityEnd(style, k)
      if (entityEnd > 0) {
        k = entityEnd - 1
        continue
      }
    }
    if (quote) {
      if (ch === quote) quote = ''
      continue
    }
    if (ch === '"' || ch === '\'') {
      quote = ch
      continue
    }
    if (ch === '(') { parenDepth++; continue }
    if (ch === ')' && parenDepth > 0) { parenDepth--; continue }
    if (ch === ';' && parenDepth === 0) {
      pushSlice(k, true)
      start = k + 1
    }
  }
  if (start < style.length) pushSlice(style.length, false)
  return decls
}
const joinCssDecls = (decls: CssDecl[]): string =>
  decls
    .map(d => (d.name ? `${d.name}: ${d.value}${d.hasSemicolon ? ';' : ''}` : `${d.raw.trim()}${d.hasSemicolon ? ';' : ''}`))
    .join(' ')
const stripImportant = (raw: string): { value: string; important: boolean } => {
  const trimmed = raw.trim()
  const lower = trimmed.toLowerCase()
  const bang = lower.lastIndexOf('!')
  if (bang >= 0 && lower.slice(bang + 1).trim() === 'important') {
    return { value: trimmed.slice(0, bang).trim(), important: true }
  }
  return { value: trimmed, important: false }
}
const transformTagStyleAttr = (tag: string, transform: (style: string) => string): string => {
  let k = 1
  while (k < tag.length && !isSpace(tag[k]) && tag[k] !== '>' && tag[k] !== '/') k++
  let out = ''
  let last = 0
  while (k < tag.length && tag[k] !== '>') {
    while (k < tag.length && (isSpace(tag[k]) || tag[k] === '/')) k++
    if (k >= tag.length || tag[k] === '>') break
    const nameStart = k
    while (k < tag.length && !isSpace(tag[k]) && tag[k] !== '=' && tag[k] !== '>' && tag[k] !== '/') k++
    const attrName = tag.slice(nameStart, k).toLowerCase()
    while (k < tag.length && isSpace(tag[k])) k++
    if (tag[k] !== '=') continue
    k++
    while (k < tag.length && isSpace(tag[k])) k++
    const q = tag[k]
    if (q !== '"' && q !== '\'') {
      while (k < tag.length && !isSpace(tag[k]) && tag[k] !== '>') k++
      continue
    }
    const valStart = k + 1
    const valEnd = tag.indexOf(q, valStart)
    if (valEnd < 0) break
    if (attrName === 'style') {
      const prevStyle = tag.slice(valStart, valEnd)
      const nextStyle = transform(prevStyle)
      if (nextStyle !== prevStyle) {
        out += tag.slice(last, valStart) + nextStyle
        last = valEnd
      }
    }
    k = valEnd + 1
  }
  return out ? out + tag.slice(last) : tag
}
const transformStyleAttributes = (html: string, transform: (style: string) => string): string => {
  if (!html) return html
  let out = ''
  let last = 0
  for (let k = 0; k < html.length; k++) {
    if (html[k] !== '<') continue
    if (html.startsWith('<!--', k)) {
      const endComment = html.indexOf('-->', k + 4)
      if (endComment < 0) break
      k = endComment + 2
      continue
    }
    if (html[k + 1] === '/' || html[k + 1] === '!') continue
    let j = k + 1
    let quote = ''
    while (j < html.length) {
      const ch = html[j]
      if (quote) {
        if (ch === quote) quote = ''
      }
      else if (ch === '"' || ch === '\'') {
        quote = ch
      }
      else if (ch === '>') {
        break
      }
      j++
    }
    if (j >= html.length || html[j] !== '>') break
    const tag = html.slice(k, j + 1)
    const nextTag = transformTagStyleAttr(tag, transform)
    if (nextTag !== tag) {
      out += html.slice(last, k) + nextTag
      last = j + 1
    }
    k = j
  }
  return out ? out + html.slice(last) : html
}
const parseCssFontSizePx = (rawValue: string): { px: number; important: boolean } | null => {
  const { value, important } = stripImportant(rawValue)
  let k = 0
  while (k < value.length && (isDigit(value[k]) || value[k] === '.')) k++
  if (k === 0) return null
  const num = Number(value.slice(0, k))
  if (!Number.isFinite(num) || num <= 0) return null
  const unit = value.slice(k).trim().toLowerCase()
  if (unit === 'px') return { px: num, important }
  if (unit === 'pt') return { px: num * (4 / 3), important }
  return null
}
/** every inline `font-family` declaration inside style attributes removed so element-level defaultFontName takes over */
export const removeInlineFontFamily = (html: string): string => {
  if (!html) return html
  return transformStyleAttributes(html, style => {
    const decls = splitCssDecls(style)
    const filtered = decls.filter(d => d.nameLower !== 'font-family')
    return filtered.length === decls.length ? style : joinCssDecls(filtered)
  })
}
/** all primary inline `font-family` names declared inside style attributes */
export const fontFamiliesIn = (html: string): string[] => {
  const fonts: string[] = []
  if (!html) return fonts
  transformStyleAttributes(html, style => {
    for (const d of splitCssDecls(style)) {
      if (d.nameLower !== 'font-family') continue
      const { value } = stripImportant(d.value)
      const primary = value.split(',')[0]?.split('&quot;').join('').split('&#39;').join('').split('\'').join('').split('"').join('').trim()
      if (primary) fonts.push(primary)
    }
    return style
  })
  return fonts
}
/** every inline font-size inside style attributes in pixels (converting pt to px) */
export const fontSizesPx = (html: string): number[] => {
  const found: number[] = []
  if (!html) return found
  transformStyleAttributes(html, style => {
    for (const d of splitCssDecls(style)) {
      if (d.nameLower !== 'font-size') continue
      const parsed = parseCssFontSizePx(d.value)
      if (parsed) found.push(parsed.px)
    }
    return style
  })
  return found
}
/** raise any inline font-size inside style attributes smaller than `minPx` up to `${minPx}px` without shrinking larger text */
export const enforceMinFontSizePx = (html: string, minPx = 14): string => {
  if (!html) return html
  return transformStyleAttributes(html, style => {
    const decls = splitCssDecls(style)
    let changed = false
    const updated = decls.map(d => {
      if (d.nameLower !== 'font-size') return d
      const parsed = parseCssFontSizePx(d.value)
      if (!parsed || parsed.px >= minPx) return d
      changed = true
      return { ...d, value: `${minPx}px${parsed.important ? ' !important' : ''}` }
    })
    return changed ? joinCssDecls(updated) : style
  })
}
/**
 * Map every inline `color:` value inside style attributes through `mapColor`.
 * Preserves `!important`, never touches custom properties like `--color:`, and skips
 * any style attribute that declares its own opaque `background-color:`.
 */
export const replaceInlineColors = (html: string, mapColor: (color: string) => string): string => {
  if (!html) return html
  return transformStyleAttributes(html, style => {
    const decls = splitCssDecls(style)
    const hasOwnOpaqueBg = decls.some(d => {
      if (d.nameLower !== 'background-color') return false
      const { value } = stripImportant(d.value)
      const tc = tinycolor(value)
      return tc.isValid() && tc.getAlpha() >= 0.6
    })
    if (hasOwnOpaqueBg) return style
    let changed = false
    const updated = decls.map(d => {
      if (d.nameLower !== 'color') return d
      const { value, important } = stripImportant(d.value)
      const next = mapColor(value)
      if (!next || next === value) return d
      changed = true
      return { ...d, value: `${next}${important ? ' !important' : ''}` }
    })
    return changed ? joinCssDecls(updated) : style
  })
}
