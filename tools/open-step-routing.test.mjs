import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

test('deck_chat routes voice-over and video creation requests to open_step scripts rather than playback-only video', () => {
  const src = readFileSync(new URL('../api/tools/deck_chat.ts', import.meta.url), 'utf8')
  assert.match(src, /scripts \(choose voice-over \/ narration audio \/ avatar \/ subtitles and click Create Video/)
  assert.match(src, /video \(watch or download an ALREADY-generated video\)/)
  assert.match(src, /ALWAYS call open_step scripts directly/)
  assert.match(src, /open_step video ONLY when the user\s+explicitly asks to watch, play, download, check render status of, or open an already-generated video/)
  assert.match(src, /video and voice \(open_step scripts\)/)
})

test('TemplateDeckPanel explains Scripts controls, avoids standalone note overwrite, and localizes goto failures', () => {
  const panel = readFileSync(new URL('../src/views/Editor/TemplateDeckPanel.vue', import.meta.url), 'utf8')
  assert.match(panel, /if \(action === 'open_step'\) \{\s*if \(!hostSteps\(\)\?\.goto\) fail\(t\('That step is not available here: open this project in ChatSlide\.'\)\)/)
  assert.match(panel, /Opening the Scripts step, where you can choose a voice or avatar and click Create Video\./)
  assert.match(panel, /Could not open \{p0\} right now\. Please try again\./)
  assert.match(panel, /refund: t\('the refund page'\)/)
  assert.match(panel, /await finalize\(langSource, errRaw, \[\], null, ''\)/)
})
