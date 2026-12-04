/* eslint-env node */
import { test } from 'node:test'
import { Buffer } from 'node:buffer'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const built = await build({
  entryPoints: ['src/utils/mediaPlayback.ts'],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
})

const {
  createMediaPlaybackController,
  isAbortPlaybackError,
  isNotAllowedPlaybackError,
} = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`)

const createDeferred = () => {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const makeError = (name, message = name) => {
  const err = new Error(message)
  err.name = name
  return err
}

test('normal play resolution waits for promise, syncs paused state, and pauses on toggle', async () => {
  let paused = true
  let playSuccessCount = 0
  let pauseSuccessCount = 0
  let errorCount = 0
  const deferred = createDeferred()

  const el = {
    paused: true,
    play() {
      return deferred.promise
    },
    pause() {
      this.paused = true
    },
  }

  const controller = createMediaPlaybackController({
    getElement: () => el,
    onPausedChange: value => {
      paused = value
    },
    onPlaySuccess: () => {
      playSuccessCount += 1
    },
    onPauseSuccess: () => {
      pauseSuccessCount += 1
    },
    onPlaybackError: () => {
      errorCount += 1
    },
  })

  const playPromise = controller.toggle()
  // Does not flip paused optimistically before play() resolves
  assert.equal(paused, true)
  assert.equal(playSuccessCount, 0)

  el.paused = false
  deferred.resolve()
  const started = await playPromise

  assert.equal(started, true)
  assert.equal(paused, false)
  assert.equal(playSuccessCount, 1)
  assert.equal(errorCount, 0)

  const afterPause = await controller.toggle()
  assert.equal(afterPause, false)
  assert.equal(el.paused, true)
  assert.equal(paused, true)
  assert.equal(pauseSuccessCount, 1)
})

test('handles NotSupportedError without unhandled rejection and keeps paused synced across repeated clicks', async () => {
  let paused = true
  const errors = []
  let playSuccessCount = 0

  const el = {
    paused: true,
    play() {
      return Promise.reject(makeError('NotSupportedError', 'Failed to load because no supported source was found.'))
    },
    pause() {
      this.paused = true
    },
  }

  const controller = createMediaPlaybackController({
    getElement: () => el,
    onPausedChange: value => {
      paused = value
    },
    onPlaySuccess: () => {
      playSuccessCount += 1
    },
    onPlaybackError: err => {
      errors.push(err)
    },
  })

  for (let i = 0; i < 3; i += 1) {
    const started = await controller.toggle()
    assert.equal(started, false)
    assert.equal(paused, true)
  }

  assert.equal(playSuccessCount, 0)
  assert.equal(errors.length, 3)
  assert.equal(errors[0].name, 'NotSupportedError')
})

test('handles NotAllowedError and AbortError without unhandled rejections or fatal load errors', async () => {
  let paused = true
  let errorCount = 0
  let nextError = makeError('NotAllowedError', 'play() failed because the user did not interact with the document first.')

  const el = {
    paused: true,
    play() {
      return Promise.reject(nextError)
    },
    pause() {
      this.paused = true
    },
  }

  const controller = createMediaPlaybackController({
    getElement: () => el,
    onPausedChange: value => {
      paused = value
    },
    onPlaybackError: () => {
      errorCount += 1
    },
  })

  assert.equal(isNotAllowedPlaybackError(nextError), true)
  assert.equal(await controller.play(), false)
  assert.equal(paused, true)
  assert.equal(errorCount, 0)

  nextError = makeError('AbortError', 'The play() request was interrupted by a call to pause().')
  assert.equal(isAbortPlaybackError(nextError), true)
  assert.equal(await controller.play(), false)
  assert.equal(paused, true)
  assert.equal(errorCount, 0)
})

test('handles synchronous throw and void return from play()', async () => {
  let paused = true
  let errorCount = 0
  let playSuccessCount = 0
  let shouldThrow = true

  const el = {
    paused: true,
    play() {
      if (shouldThrow) throw makeError('NotSupportedError')
      this.paused = false
    },
    pause() {
      this.paused = true
    },
  }

  const controller = createMediaPlaybackController({
    getElement: () => el,
    onPausedChange: value => {
      paused = value
    },
    onPlaySuccess: () => {
      playSuccessCount += 1
    },
    onPlaybackError: () => {
      errorCount += 1
    },
  })

  assert.equal(await controller.play(), false)
  assert.equal(paused, true)
  assert.equal(errorCount, 1)
  assert.equal(playSuccessCount, 0)

  shouldThrow = false
  assert.equal(await controller.play(), true)
  assert.equal(paused, false)
  assert.equal(playSuccessCount, 1)
})

test('rapid play -> pause race ignores stale resolution/rejection and preserves paused state', async () => {
  let paused = true
  let playSuccessCount = 0
  let pauseSuccessCount = 0
  let errorCount = 0
  const pending = createDeferred()

  const el = {
    paused: true,
    play() {
      return pending.promise
    },
    pause() {
      this.paused = true
    },
  }

  const controller = createMediaPlaybackController({
    getElement: () => el,
    onPausedChange: value => {
      paused = value
    },
    onPlaySuccess: () => {
      playSuccessCount += 1
    },
    onPauseSuccess: () => {
      pauseSuccessCount += 1
    },
    onPlaybackError: () => {
      errorCount += 1
    },
  })

  const playPromise = controller.play()
  assert.equal(controller.pause(), true)
  assert.equal(paused, true)
  assert.equal(pauseSuccessCount, 1)

  pending.reject(makeError('AbortError'))
  assert.equal(await playPromise, false)
  assert.equal(paused, true)
  assert.equal(playSuccessCount, 0)
  assert.equal(errorCount, 0)

  // Also test late resolution after pause()
  const late = createDeferred()
  el.play = () => late.promise
  const playPromise2 = controller.play()
  controller.pause()
  late.resolve()
  assert.equal(await playPromise2, false)
  assert.equal(paused, true)
  assert.equal(playSuccessCount, 0)
})

test('rapid play -> play race and reset() ignore superseded attempts', async () => {
  let paused = true
  let errorCount = 0
  let playSuccessCount = 0
  const first = createDeferred()
  const second = createDeferred()
  let call = 0

  const el = {
    paused: true,
    play() {
      call += 1
      return call === 1 ? first.promise : second.promise
    },
    pause() {
      this.paused = true
    },
  }

  const controller = createMediaPlaybackController({
    getElement: () => el,
    onPausedChange: value => {
      paused = value
    },
    onPlaySuccess: () => {
      playSuccessCount += 1
    },
    onPlaybackError: () => {
      errorCount += 1
    },
  })

  const p1 = controller.play()
  const p2 = controller.play()

  el.paused = false
  second.resolve()
  assert.equal(await p2, true)
  assert.equal(paused, false)
  assert.equal(playSuccessCount, 1)

  first.reject(makeError('NotSupportedError'))
  assert.equal(await p1, false)
  assert.equal(paused, false)
  assert.equal(errorCount, 0)

  // reset() invalidates in-flight play
  const third = createDeferred()
  el.paused = true
  el.play = () => third.promise
  const p3 = controller.play()
  controller.reset()
  el.paused = false
  third.resolve()
  assert.equal(await p3, false)
})

test('onPlay, onPause, and sync reflect actual element paused state', () => {
  let paused = true
  const el = {
    paused: true,
    play() {},
    pause() {
      this.paused = true
    },
  }

  const controller = createMediaPlaybackController({
    getElement: () => el,
    onPausedChange: value => {
      paused = value
    },
  })

  el.paused = false
  controller.onPlay()
  assert.equal(paused, false)

  el.paused = true
  controller.onPause()
  assert.equal(paused, true)

  el.paused = false
  controller.sync()
  assert.equal(paused, false)
})

test('null/unmounted element and dispose() handle races safely without mutating state', async () => {
  let paused = true
  let pausedChanges = 0
  let errorCount = 0
  const pending = createDeferred()

  let el = {
    paused: true,
    play() {
      return pending.promise
    },
    pause() {
      this.paused = true
    },
  }

  const controller = createMediaPlaybackController({
    getElement: () => el,
    onPausedChange: value => {
      paused = value
      pausedChanges += 1
    },
    onPlaybackError: () => {
      errorCount += 1
    },
  })

  const inFlight = controller.play()
  el = null
  controller.dispose()

  pending.reject(makeError('NotSupportedError'))
  assert.equal(await inFlight, false)
  assert.equal(pausedChanges, 0)
  assert.equal(errorCount, 0)

  // Subsequent calls on null / disposed controller are no-ops
  const nullController = createMediaPlaybackController({
    getElement: () => null,
    onPausedChange: value => {
      paused = value
    },
  })

  paused = false
  assert.equal(await nullController.play(), false)
  assert.equal(paused, true)
  paused = false
  assert.equal(nullController.pause(), false)
  assert.equal(paused, true)
  paused = false
  assert.equal(await nullController.toggle(), false)
  assert.equal(paused, true)
})
