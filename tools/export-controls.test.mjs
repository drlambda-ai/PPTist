/* eslint-env node */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from 'vue/compiler-sfc'
import { compile, createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'

for (const file of ['Editor/EditorHeader/index.vue', 'Mobile/MobileChat.vue']) {
  test(file + ' keeps the download affordance when export requires an upgrade', async () => {
    const source = readFileSync('src/views/' + file, 'utf8')
    const { descriptor } = parse(source)
    compileScript(descriptor, { id: file })
    const template = descriptor.template.content
    const start = template.lastIndexOf('<button', template.indexOf('export-button'))
    const button = template.slice(start, template.indexOf('</button>', start) + 9)
    const render = compile(button, { isCustomElement: tag => tag.startsWith('i-icon-') })
    for (const exportLocked of [true, false]) {
      const app = createSSRApp({ render, setup: () => ({
        exportLocked, t: key => key, exportLabel: 'Export', download: () => {},
      }) })
      app.directive('tooltip', {})
      const html = await renderToString(app)
      assert.ok(html.includes('i-icon-park-outline:download'))
      assert.equal(html.includes('i-icon-park-outline:lock'), exportLocked)
    }
  })
}
