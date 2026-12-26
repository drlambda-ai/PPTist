import test from 'node:test'
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function loadTsModule(relPath) {
  const result = buildSync({
    entryPoints: [path.join(root, relPath)],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
  })
  const code = result.outputFiles[0].text
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
}

test('waitForFontsReady resolves promptly when fonts.ready settles', async () => {
  const { waitForFontsReady } = await loadTsModule('src/utils/fontReady.ts')
  let resolved = false
  const ready = new Promise(resolve => setTimeout(() => {
    resolved = true
    resolve(undefined)
  }, 15))
  await waitForFontsReady({ ready }, 500)
  assert.equal(resolved, true)
})

test('waitForFontsReady bounds a stalled fonts.ready promise', async () => {
  const { waitForFontsReady } = await loadTsModule('src/utils/fontReady.ts')
  const never = new Promise(() => {})
  const start = Date.now()
  await waitForFontsReady({ ready: never }, 40)
  const elapsed = Date.now() - start
  assert.ok(elapsed >= 30 && elapsed < 400, `expected bounded timeout, got ${elapsed}ms`)
})

test('waitForFontsReady handles null/undefined and rejected fonts.ready without throwing', async () => {
  const { waitForFontsReady } = await loadTsModule('src/utils/fontReady.ts')
  await waitForFontsReady(null, 50)
  await waitForFontsReady(undefined, 50)
  await waitForFontsReady({ ready: Promise.reject(new Error('network blocked')) }, 50)
})

test('TextArea syncs IME commits via compositionend and change in addition to input', () => {
  const src = fs.readFileSync(path.join(root, 'src/components/TextArea.vue'), 'utf8')
  assert.match(src, /@input="\$event => handleInput\(\$event\)"/)
  assert.match(src, /@change="\$event => handleInput\(\$event\)"/)
  assert.match(src, /@compositionend="\$event => handleInput\(\$event\)"/)
})

test('TemplateDeckPanel bounds fonts.ready wait via waitForFontsReady', () => {
  const src = fs.readFileSync(path.join(root, 'src/views/Editor/TemplateDeckPanel.vue'), 'utf8')
  assert.match(src, /waitForFontsReady\(document\.fonts, 2000\)/)
  assert.doesNotMatch(src, /await document\.fonts\?\.ready/)
})
