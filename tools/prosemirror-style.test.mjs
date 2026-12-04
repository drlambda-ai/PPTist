/* eslint-env node */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as sass from 'sass'

const stripCssComments = (css) => {
  let result = ''
  let i = 0
  while (i < css.length) {
    if (css[i] === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2)
      if (end === -1) break
      i = end + 2
      continue
    }
    result += css[i]
    i += 1
  }
  return result
}

const parseCssBlocks = (css) => {
  const clean = stripCssComments(css)
  const blocks = []
  let pos = 0
  while (pos < clean.length) {
    const open = clean.indexOf('{', pos)
    if (open === -1) break
    const close = clean.indexOf('}', open + 1)
    if (close === -1) break
    const selectorText = clean.slice(pos, open).trim()
    const bodyText = clean.slice(open + 1, close).trim()
    const declarations = bodyText
      .split(';')
      .map(entry => entry.trim())
      .filter(Boolean)
      .map(entry => {
        const colon = entry.indexOf(':')
        if (colon === -1) return null
        return {
          prop: entry.slice(0, colon).trim().toLowerCase(),
          value: entry.slice(colon + 1).trim().toLowerCase(),
        }
      })
      .filter(Boolean)
    blocks.push({
      selectors: selectorText.split(',').map(s => s.trim()).filter(Boolean),
      declarations,
    })
    pos = close + 1
  }
  return blocks
}

const stripParenthesized = (text) => {
  let result = ''
  let depth = 0
  for (const ch of text) {
    if (ch === '(') {
      depth += 1
      continue
    }
    if (ch === ')') {
      if (depth > 0) depth -= 1
      continue
    }
    if (depth === 0) result += ch
  }
  return result
}

const selectorMatchesClass = (selector, className) => {
  const topLevel = stripParenthesized(selector)
  let idx = 0
  while (idx < topLevel.length) {
    const found = topLevel.indexOf(className, idx)
    if (found === -1) return false
    const nextChar = topLevel[found + className.length]
    const boundaryChars = [undefined, ':', '.', '[', ' ', '\t', '\n']
    if (boundaryChars.includes(nextChar)) {
      const tail = topLevel.slice(found + className.length)
      const hasDescendant = tail.includes(' ') || tail.includes('>') || tail.includes('+') || tail.includes('~')
      if (!hasDescendant) return true
    }
    idx = found + className.length
  }
  return false
}

test('bootstrap imports prosemirror.css before custom prosemirror.scss', () => {
  const bootstrap = readFileSync('src/bootstrap.ts', 'utf8')
  const baseIdx = bootstrap.indexOf('prosemirror-view/style/prosemirror.css')
  const customIdx = bootstrap.indexOf('@/assets/styles/prosemirror.scss')
  assert.notEqual(baseIdx, -1, 'bootstrap.ts should import prosemirror-view/style/prosemirror.css')
  assert.notEqual(customIdx, -1, 'bootstrap.ts should import @/assets/styles/prosemirror.scss')
  assert.ok(baseIdx < customIdx, 'prosemirror.css must load before custom prosemirror.scss')
})

test('prosemirror-view css sets pre-wrap/break-spaces on .ProseMirror', () => {
  const baseCss = readFileSync('node_modules/prosemirror-view/style/prosemirror.css', 'utf8')
  const blocks = parseCssBlocks(baseCss)
  const whiteSpaces = blocks
    .filter(block => block.selectors.some(sel => selectorMatchesClass(sel, '.ProseMirror')))
    .flatMap(block => block.declarations)
    .filter(decl => decl.prop === 'white-space')
    .map(decl => decl.value)

  assert.ok(whiteSpaces.includes('pre-wrap'), 'prosemirror.css should declare white-space: pre-wrap on .ProseMirror')
})

test('prosemirror.scss does not override .ProseMirror white-space to normal and preserves .ProseMirror-static', () => {
  const scssSource = readFileSync('src/assets/styles/prosemirror.scss', 'utf8')
  const preamble = "@import 'src/assets/styles/variable.scss';\n@import 'src/assets/styles/mixin.scss';\n"
  const compiled = sass.compileString(preamble + scssSource, { loadPaths: ['.'] })
  const blocks = parseCssBlocks(compiled.css)

  const forbiddenValues = ['normal', 'nowrap', 'pre-line']
  const proseMirrorWhiteSpaces = blocks
    .filter(block => block.selectors.some(sel => selectorMatchesClass(sel, '.ProseMirror')))
    .flatMap(block => block.declarations)
    .filter(decl => decl.prop === 'white-space')
    .map(decl => decl.value)

  for (const val of proseMirrorWhiteSpaces) {
    assert.ok(
      !forbiddenValues.includes(val),
      `prosemirror.scss must not set .ProseMirror white-space to ${val}`,
    )
  }

  const staticWhiteSpaces = blocks
    .filter(block => block.selectors.some(sel => selectorMatchesClass(sel, '.ProseMirror-static')))
    .flatMap(block => block.declarations)
    .filter(decl => decl.prop === 'white-space')
    .map(decl => decl.value)

  assert.ok(
    staticWhiteSpaces.includes('normal'),
    'prosemirror.scss should preserve white-space: normal on .ProseMirror-static',
  )
})
