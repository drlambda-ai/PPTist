import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { runBootSequence } from '../src/utils/boot.ts'

test('runBootSequence boots cleanly after initLocale resolves', async () => {
  const order = []
  let fatalCalled = false
  const ok = await runBootSequence({
    initLocale: () => {
      order.push('locale')
      return Promise.resolve()
    },
    loadBootstrap: () => {
      order.push('bootstrap')
      return Promise.resolve()
    },
    onFatal: () => {
      fatalCalled = true
    },
    localeTimeoutMs: 50,
    retryDelayMs: 1,
  })
  assert.equal(ok, true)
  assert.equal(fatalCalled, false)
  assert.deepEqual(order, ['locale', 'bootstrap'])
})

test('runBootSequence passes localeTimeoutMs to initLocale and proceeds if initLocale rejects', async () => {
  let receivedTimeout = 0
  let booted = false
  const ok = await runBootSequence({
    initLocale: timeoutMs => {
      receivedTimeout = timeoutMs ?? 0
      return Promise.reject(new Error('locale load failed'))
    },
    loadBootstrap: () => {
      booted = true
      return Promise.resolve()
    },
    onFatal: () => {
      assert.fail('should not call onFatal')
    },
    localeTimeoutMs: 15,
    retryDelayMs: 1,
  })
  assert.equal(ok, true)
  assert.equal(booted, true)
  assert.equal(receivedTimeout, 15)
})

test('runBootSequence retries transient JS bootstrap failure once and succeeds', async () => {
  let attempts = 0
  const ok = await runBootSequence({
    initLocale: () => Promise.resolve(),
    loadBootstrap: () => {
      attempts += 1
      if (attempts === 1) return Promise.reject(new Error('chunk 404'))
      return Promise.resolve()
    },
    onFatal: () => {
      assert.fail('should not call onFatal after successful retry')
    },
    localeTimeoutMs: 50,
    retryDelayMs: 5,
  })
  assert.equal(ok, true)
  assert.equal(attempts, 2)
})

test('runBootSequence does not retry Vite CSS preload errors in-place', async () => {
  let attempts = 0
  let captured = null
  const ok = await runBootSequence({
    initLocale: () => Promise.resolve(),
    loadBootstrap: () => {
      attempts += 1
      return Promise.reject(new Error('Unable to preload CSS for ./assets/bootstrap.css'))
    },
    onFatal: err => {
      captured = err
    },
    localeTimeoutMs: 50,
    retryDelayMs: 5,
  })
  assert.equal(ok, false)
  assert.equal(attempts, 1)
  assert.ok(captured instanceof Error && captured.message.startsWith('Unable to preload CSS'))
})

test('runBootSequence invokes onFatal when bootstrap fails after retry', async () => {
  let attempts = 0
  let captured = null
  const ok = await runBootSequence({
    initLocale: () => Promise.resolve(),
    loadBootstrap: () => {
      attempts += 1
      return Promise.reject(new Error(`chunk fail ${attempts}`))
    },
    onFatal: err => {
      captured = err
    },
    localeTimeoutMs: 50,
    retryDelayMs: 5,
  })
  assert.equal(ok, false)
  assert.equal(attempts, 2)
  assert.ok(captured instanceof Error && captured.message === 'chunk fail 2')
})

test('main.ts uses runBootSequence and i18n.ts bounds initLocale with settled fallback guard', () => {
  const mainSrc = fs.readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
  assert.ok(mainSrc.includes('runBootSequence('))
  assert.ok(mainSrc.includes('renderBootFailure'))

  const i18nSrc = fs.readFileSync(new URL('../src/i18n.ts', import.meta.url), 'utf8')
  assert.ok(i18nSrc.includes('initLocale(timeoutMs'))
  assert.ok(i18nSrc.includes('Promise.race'))
  assert.ok(i18nSrc.includes("lang = 'en'"))
  assert.ok(i18nSrc.includes("direction = 'ltr'"))
})
