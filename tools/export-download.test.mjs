/* eslint-env node */
import { test } from 'node:test'
import { Buffer } from 'node:buffer'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const importBundled = async (entryPoint) => {
  const built = await build({
    entryPoints: [entryPoint],
    tsconfig: 'tsconfig.app.json',
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
  })
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`)
}

const { triggerBlobDownload } = await importBundled('src/utils/downloadBlob.ts')

test('triggerBlobDownload omits rel=noopener and target so Chromium downloads without opening a blank tab', () => {
  const originalDocument = global.document
  const originalCreateObjectURL = URL.createObjectURL
  const originalRevokeObjectURL = URL.revokeObjectURL
  const originalSetTimeout = global.setTimeout

  const anchor = {
    href: '',
    download: '',
    rel: '',
    target: '',
    style: { display: '' },
    clicked: false,
    removed: false,
    click() {
      this.clicked = true
    },
    remove() {
      this.removed = true
    },
  }
  const appended = []
  const scheduled = []
  const revoked = []

  try {
    global.document = {
      createElement: (tag) => {
        assert.equal(tag, 'a')
        return anchor
      },
      body: {
        appendChild: (node) => {
          appended.push(node)
          return node
        },
      },
    }
    URL.createObjectURL = () => 'blob:https://app.chatslide.ai/test-export'
    URL.revokeObjectURL = (url) => {
      revoked.push(url)
    }
    global.setTimeout = (fn, delay) => {
      scheduled.push({ fn, delay })
      return scheduled.length
    }

    const blob = new Blob(['pptx'], {
      type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    })
    triggerBlobDownload(blob, 'slides.pptx')

    assert.equal(appended.length, 1)
    assert.equal(anchor.href, 'blob:https://app.chatslide.ai/test-export')
    assert.equal(anchor.download, 'slides.pptx')
    assert.equal(anchor.rel, '')
    assert.equal(anchor.target, '')
    assert.equal(anchor.style.display, 'none')
    assert.equal(anchor.clicked, true)
    assert.equal(scheduled.length, 2)
    scheduled[0].fn()
    assert.equal(anchor.removed, true)
    scheduled[1].fn()
    assert.deepEqual(revoked, ['blob:https://app.chatslide.ai/test-export'])
  }
  finally {
    global.document = originalDocument
    URL.createObjectURL = originalCreateObjectURL
    URL.revokeObjectURL = originalRevokeObjectURL
    global.setTimeout = originalSetTimeout
  }
})

test('ExportPPTX keeps a native download when the browser blocks automatic clicks', () => {
  const source = readFileSync('src/views/Editor/ExportDialog/ExportPPTX.vue', 'utf8')
  const classIdx = source.indexOf('class="export-download-link"')
  assert.notEqual(classIdx, -1, 'export-download-link anchor should exist')
  const start = source.lastIndexOf('<a', classIdx)
  assert.notEqual(start, -1)
  const end = source.indexOf('>', classIdx)
  assert.notEqual(end, -1)
  const tag = source.slice(start, end + 1)
  assert.equal(tag.includes('noopener'), false, 'download anchor must not set rel="noopener"')
  assert.equal(tag.includes('_blank'), false, 'download anchor must not set target="_blank"')
  assert.ok(tag.includes(':href="exportStatus.downloadUrl"'))
  assert.ok(!tag.includes('@click') && !tag.includes('v-on:click'), 'keep the user click on the link')
  assert.equal(tag.includes(':download='), true, 'download anchor must keep :download binding')
})
