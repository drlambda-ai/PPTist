/* eslint-env node */
/* global globalThis */
import { test } from 'node:test'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const built = await build({
  entryPoints: ['scripts/e2e/openrouter-llm.mts'],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
})

const { install } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`)

test('openrouter-llm translates Responses API payload and tool_calls response cleanly', async () => {
  const prevFetch = globalThis.fetch
  const prevOrKey = process.env.OPENROUTER_API_KEY
  const prevOaiKey = process.env.OPENAI_API_KEY
  process.env.OPENROUTER_API_KEY = 'or-test-key'

  const seen = []
  globalThis.fetch = (url, init) => {
    seen.push({ url: String(url), body: JSON.parse(String(init?.body || '{}')) })
    return Promise.resolve(new Response(JSON.stringify({
      choices: [{
        message: {
          role: 'assistant',
          content: null,
          tool_calls: [{ id: 'tc_1', type: 'function', function: { name: 'apply_theme', arguments: '{"pages":[],"background":"#111827","font_color":"#FFFFFF","colors":["#FF2800"],"font":"","each_page_different":false}' } }],
        },
      }],
      usage: { prompt_tokens: 120, completion_tokens: 30 },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  }

  try {
    install('qwen/qwen3.8-flash')
    const r = await globalThis.fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-6-luna',
        tool_choice: 'required',
        tools: [{ type: 'function', name: 'apply_theme', description: 'Theme', parameters: { type: 'object', properties: {} } }],
        input: [{ role: 'system', content: 'Sys' }, { role: 'user', content: 'Make it darker' }],
      }),
    })
    assert.equal(r.status, 200)
    const out = await r.json()
    assert.equal(seen[0].url, 'https://openrouter.ai/api/v1/chat/completions')
    assert.equal(seen[0].body.model, 'qwen/qwen3.8-flash')
    assert.equal(seen[0].body.tools[0].function.name, 'apply_theme')
    assert.equal(out.output[0].type, 'function_call')
    assert.equal(out.output[0].name, 'apply_theme')
  }
  finally {
    globalThis.fetch = prevFetch
    if (prevOrKey === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = prevOrKey
    if (prevOaiKey === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = prevOaiKey
  }
})
