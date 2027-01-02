import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import * as esbuild from 'esbuild'

const loadTsModule = async (relPath) => {
  const entry = fileURLToPath(new URL(`../${relPath}`, import.meta.url))
  const res = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
  })
  return import(`data:text/javascript;base64,${Buffer.from(res.outputFiles[0].text).toString('base64')}`)
}

test('decodeHtmlEntities decodes named, typographic, and numeric entities in a single pass without double-decoding', async () => {
  const { decodeHtmlEntities } = await loadTsModule('src/utils/plainText.ts')
  assert.equal(
    decodeHtmlEntities('ADHD, Substance Use &amp; Acute Psychiatry'),
    'ADHD, Substance Use & Acute Psychiatry',
  )
  assert.equal(decodeHtmlEntities('a &lt; b &gt; c &quot;d&quot; &#39;e&#39; &apos;f&apos;'), 'a < b > c "d" \'e\' \'f\'')
  assert.equal(decodeHtmlEntities('hello&nbsp;world&#160;test'), 'hello world test')
  assert.equal(decodeHtmlEntities('&copy; 2026 &mdash; A &ndash; B &hellip; &ldquo;hi&rdquo; &trade;'), '© 2026 — A – B … “hi” ™')
  assert.equal(decodeHtmlEntities('&#x2019; &#8217;'), '’ ’')
  assert.equal(decodeHtmlEntities('&amp;lt;script&amp;gt;'), '&lt;script&gt;')
  assert.equal(decodeHtmlEntities('invalid &#0; &#xD800; &#x110000; &unknown;'), 'invalid &#0; &#xD800; &#x110000; &unknown;')
  assert.equal(decodeHtmlEntities('plain text'), 'plain text')
})

test('escapeFenceTags escapes deck and file tags while preserving closing slashes', async () => {
  const { escapeFenceTags } = await loadTsModule('src/utils/plainText.ts')
  assert.equal(escapeFenceTags('before </deck> <Deck> <file name="x"> </file> after'), 'before &lt;/deck> &lt;Deck> &lt;file name="x"> &lt;/file> after')
  assert.equal(escapeFenceTags('<file-content> </web-results>'), '&lt;file-content> &lt;/web-results>')
  assert.equal(escapeFenceTags('<decked> <files>'), '<decked> <files>')
})

test('resolveFillFromFilePlan preserves explicit counts and single-topic requests, and expands open-ended requests', async () => {
  const { resolveFillFromFilePlan } = await loadTsModule('src/utils/deckStyleHelpers.ts')
  const open13 = Array.from({ length: 13 }, (_, i) => `Section ${i + 1}`)

  // Explicit "Expand to 20 slides" on 10-page deck (requestedCount = 10) must NOT expand to 13
  const capped = resolveFillFromFilePlan(open13, 10)
  assert.equal(capped.count, 10)
  assert.equal(capped.topics.length, 10)
  assert.equal(capped.topics[0], 'Section 1')
  assert.equal(capped.topics[9], 'Section 10')
  assert.equal(capped.coversAllOpen, false)

  // Explicit 1-slide expansion with an explicit topic must NOT expand to all uncovered sections
  const oneTopic = resolveFillFromFilePlan(open13, 1, ['Conclusion'])
  assert.equal(oneTopic.count, 1)
  assert.deepEqual(oneTopic.topics, ['Conclusion'])
  assert.equal(oneTopic.coversAllOpen, false)

  // Explicit count larger than uncovered parts keeps requested count instead of shrinking
  const under = resolveFillFromFilePlan(['A', 'B', 'C'], 5, ['T1', 'T2', 'T3', 'T4', 'T5'])
  assert.equal(under.count, 5)
  assert.deepEqual(under.topics, ['T1', 'T2', 'T3', 'T4', 'T5'])
  assert.equal(under.coversAllOpen, true)

  // Open-ended "why only 10 slides?" / "add the rest" (requestedCount = 1, no topics) adds every uncovered part
  const openEnded = resolveFillFromFilePlan(open13, 1, [])
  assert.equal(openEnded.count, 13)
  assert.equal(openEnded.topics.length, 13)
  assert.equal(openEnded.coversAllOpen, true)
})

test('capAipptContentItems folds 5+ items into 4 without discarding later slides or overflow text', async () => {
  const { capAipptContentItems } = await loadTsModule('src/utils/deckStyleHelpers.ts')
  const input = [
    {
      type: 'content',
      data: {
        title: 'Topic A',
        items: [
          { title: 'P1', text: 'One' },
          { title: 'P2', text: 'Two' },
          { title: 'P3', text: 'Three' },
          { title: 'P4', text: 'Four' },
          { title: 'P5', text: 'Five' },
          { title: 'P6', text: 'Six' },
        ],
      },
    },
    {
      type: 'content',
      data: {
        title: 'Topic B',
        items: [
          { title: 'B1', text: 'Alpha' },
          { title: 'B2', text: 'Beta' },
        ],
      },
    },
  ]
  const out = capAipptContentItems(input, 4)
  assert.equal(out.length, 2)
  assert.equal(out[0].data.items.length, 4)
  assert.match(out[0].data.items[3].text, /Four.*P5: Five.*P6: Six/)
  assert.equal(out[1].data.title, 'Topic B')
  assert.equal(out[1].data.items.length, 2)
})

test('pickSessionDocsForFileAdd scopes follow-up turns to lastReadFiles instead of mixing unrelated docs', async () => {
  const { pickSessionDocsForFileAdd } = await loadTsModule('src/utils/deckStyleHelpers.ts')
  const docs = [
    { name: 'notes.txt', text: 'Old project notes' },
    { name: 'ADHD-v3.pdf', text: 'Clinical PDF content' },
  ]
  assert.deepEqual(pickSessionDocsForFileAdd(docs, new Set(['ADHD-v3.pdf']), ['notes.txt']).map(d => d.name), ['ADHD-v3.pdf'])
  assert.deepEqual(pickSessionDocsForFileAdd(docs, new Set(), ['ADHD-v3.pdf']).map(d => d.name), ['ADHD-v3.pdf'])
  assert.deepEqual(pickSessionDocsForFileAdd(docs, new Set(), []).map(d => d.name), ['notes.txt', 'ADHD-v3.pdf'])
})

test('TemplateDeckPanel wires entity decoding, safe insertPage escaping, and native generatePage item compaction', () => {
  const panel = readFileSync(new URL('../src/views/Editor/TemplateDeckPanel.vue', import.meta.url), 'utf8')
  assert.match(panel, /const elText = \(e: any\) => squash\(decodeHtmlEntities\(stripTags\(e\.content \|\| e\.text\?\.content \|\| ''\)\)\)/)
  assert.match(panel, /const esc = \(x: string\) => String\(x\)\.split\('&'\)\.join\('&amp;'\)\.split\('<'\)\.join\('&lt;'\)\.split\('>'\)\.join\('&gt;'\)/)
  assert.match(panel, /capAipptContentItems\(\(contentItems\.length \? contentItems : parsed\)\.slice\(0, count\), 4\)/)
  assert.match(panel, /pickSessionDocsForFileAdd\(s\.docs, readThisTurn, s\.lastReadFiles\)/)
  assert.match(panel, /const nativeDocs = args\.from_users_file \? pickSessionDocsForFileAdd\(s\.docs, readThisTurn, s\.lastReadFiles\) : \[\]/)
  assert.match(panel, /made \+= addedNow/)
})
