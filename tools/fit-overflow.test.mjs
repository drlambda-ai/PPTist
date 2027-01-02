/* eslint-env node */
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')

const loadTsModule = async (relPath) => {
  const result = await build({
    entryPoints: [path.join(repoRoot, relPath)],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    tsconfig: path.join(repoRoot, 'tsconfig.app.json'),
  })
  const code = result.outputFiles[0].text
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
}

test('fitOverflow keeps shrinking overflowing titles on round >= 1 even after height hits room', async () => {
  const { computeFitOverflowScale, resolveFitOverflowUpdate } = await loadTsModule('src/utils/fitOverflowStep.ts')

  const scaleFont = (html, k) => {
    const size = Number(html.split('font-size: ')[1].split('px')[0])
    const next = Math.max(9, Math.round(size * k * 10) / 10)
    return html.replace(`${size}px`, `${next}px`)
  }

  // Round 0: 37px title needs 110px in 62px room, box grows from 35 -> 62 and shrinks once
  const r0Html = '<p><span style="font-size: 37px">Compare colors and shapes; submit via app</span></p>'
  const k0 = computeFitOverflowScale(62, 110)
  const r0 = resolveFitOverflowUpdate({
    need: 110,
    room: 62,
    height: 35,
    round: 0,
    hasSpacedFrom: false,
    html: r0Html,
    released: false,
    shrink: () => scaleFont(r0Html, k0),
  })
  assert.equal(r0.action, 'update')
  assert.equal(r0.height, 62)
  assert.notEqual(r0.content, r0Html)

  // Round 1: height is now equal to room (62), but wrapped text still needs 84px > 62px.
  // Regression: previously skipped because (room <= e.height + 2 && round && !was).
  const k1 = computeFitOverflowScale(62, 84)
  const r1 = resolveFitOverflowUpdate({
    need: 84,
    room: 62,
    height: 62,
    round: 1,
    hasSpacedFrom: false,
    html: r0.content,
    released: false,
    shrink: () => scaleFont(r0.content, k1),
  })
  assert.equal(r1.action, 'update')
  assert.equal(r1.height, 62)
  assert.notEqual(r1.content, r0.content)
})

test('fitOverflow stops cleanly once text is already at 9px floor and cannot grow', async () => {
  const { resolveFitOverflowUpdate } = await loadTsModule('src/utils/fitOverflowStep.ts')

  const minHtml = '<p><span style="font-size: 9px">Dense title</span></p>'
  const res = resolveFitOverflowUpdate({
    need: 80,
    room: 62,
    height: 62,
    round: 2,
    hasSpacedFrom: false,
    html: minHtml,
    released: true,
    shrink: () => minHtml,
  })
  assert.equal(res.action, 'skip')
})

test('fitOverflow skips boxes with room <= 8 or already fitting with no height growth', async () => {
  const { resolveFitOverflowUpdate } = await loadTsModule('src/utils/fitOverflowStep.ts')

  const html = '<p><span style="font-size: 24px">Short title</span></p>'
  assert.equal(
    resolveFitOverflowUpdate({
      need: 40,
      room: 6,
      height: 35,
      round: 0,
      hasSpacedFrom: false,
      html,
      released: false,
      shrink: () => html,
    }).action,
    'skip',
  )
  assert.equal(
    resolveFitOverflowUpdate({
      need: 60,
      room: 62,
      height: 62,
      round: 1,
      hasSpacedFrom: false,
      html,
      released: false,
      shrink: () => html,
    }).action,
    'skip',
  )
})

test('fitOverflow preserves floor when hasSpacedFrom is false (set_font_size contract)', async () => {
  const { resolveFitOverflowUpdate } = await loadTsModule('src/utils/fitOverflowStep.ts')

  const html = '<p><span style="font-size: 20px">Enlarged heading</span></p>'
  const calls = []
  const res = resolveFitOverflowUpdate({
    need: 90,
    room: 62,
    height: 62,
    round: 0,
    hasSpacedFrom: false,
    html,
    released: false,
    shrink: (useFloor) => {
      calls.push(useFloor)
      return useFloor ? html : '<p><span style="font-size: 14px">Enlarged heading</span></p>'
    },
  })
  assert.deepEqual(calls, [true])
  assert.equal(res.action, 'skip')
  assert.equal(res.releaseFloor, undefined)
})

test('fitOverflow releases floor when hasSpacedFrom is true and box still overflows at floor', async () => {
  const { resolveFitOverflowUpdate } = await loadTsModule('src/utils/fitOverflowStep.ts')

  const html = '<p><span style="font-size: 14px">Spaced body</span></p>'
  const smaller = '<p><span style="font-size: 11px">Spaced body</span></p>'
  const calls = []
  const res = resolveFitOverflowUpdate({
    need: 90,
    room: 62,
    height: 62,
    round: 2,
    hasSpacedFrom: true,
    html,
    released: false,
    shrink: (useFloor) => {
      calls.push(useFloor)
      return useFloor ? html : smaller
    },
  })
  assert.deepEqual(calls, [true, false])
  assert.equal(res.action, 'update')
  assert.equal(res.releaseFloor, true)
  assert.equal(res.content, smaller)
})

test('repeated fits retain 60% of each original size and respect higher explicit floors', async () => {
  const { buildFitOverflowFloors, computeFitOverflowScale, shrinkFitOverflowFontSize } =
    await loadTsModule('src/utils/fitOverflowStep.ts')
  const original = [40, 21, 11]
  const minimum = buildFitOverflowFloors(original, [undefined, 16])
  for (const need of [100, 300]) {
    let sizes = original
    const scale = computeFitOverflowScale(64, need)
    for (let round = 0; round < 3; round++) {
      sizes = sizes.map((px, i) => shrinkFitOverflowFontSize(px, scale, minimum[i]))
    }
    assert.deepEqual(sizes, [24, 16, 9])
  }
  assert.deepEqual(buildFitOverflowFloors(original, [14], true), [14])
  // A 2.5x enlargement must be able to retreat to the 20px size that fit before the edit.
  const [floor] = buildFitOverflowFloors([50], [20])
  let enlarged = 50
  for (let round = 0; round < 3; round++) enlarged = shrinkFitOverflowFontSize(enlarged, 0.6, floor)
  assert.equal(enlarged, 20)
})
