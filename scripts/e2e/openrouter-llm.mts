// Eval only (LLM_OPENROUTER_MODEL=<vendor/model>, imported by scripts/e2e/route.mts, never by api/ or Vercel):
// routes OpenAI /v1/responses and /v1/chat/completions calls through OpenRouter so routing can be benchmarked across
// non-OpenAI models cleanly without touching production handler logic.
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

function resolveOpenRouterKey(): string {
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY
  const envFile = join(homedir(), '.agents', '.env.global')
  if (!existsSync(envFile)) return ''
  for (const raw of readFileSync(envFile, 'utf8').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#') || !line.startsWith('OPENROUTER_API_KEY=')) continue
    return line.slice('OPENROUTER_API_KEY='.length).trim().split('"').join('').split("'").join('')
  }
  return ''
}

const msgText = (c: any): string =>
  typeof c === 'string'
    ? c
    : Array.isArray(c)
      ? c.map(x => (typeof x === 'string' ? x : x?.text ?? '')).filter(Boolean).join('\n')
      : c?.text ?? (c === undefined || c === null ? '' : JSON.stringify(c))

function toChatMessages(items: any[]): any[] {
  const out: any[] = []
  for (const m of items) {
    if (m?.type === 'function_call') {
      out.push({
        role: 'assistant',
        content: null,
        tool_calls: [{ id: m.call_id || 'call_0', type: 'function', function: { name: m.name, arguments: String(m.arguments || '{}') } }],
      })
    }
    else if (m?.type === 'function_call_output') {
      out.push({ role: 'tool', tool_call_id: m.call_id || 'call_0', content: msgText(m.output) })
    }
    else if (m?.role) {
      out.push({ role: m.role, content: Array.isArray(m.content) ? msgText(m.content) : m.content })
    }
  }
  return out
}

let realFetch: typeof fetch

async function forwardToOpenRouter(model: string, key: string, b: any, isResponses: boolean): Promise<Response> {
  const messages = isResponses
    ? toChatMessages(typeof b.input === 'string' ? [{ role: 'user', content: b.input }] : b.input || [])
    : (b.messages || [])
  const tools = isResponses
    ? (b.tools || []).filter((t: any) => t.type === 'function').map((t: any) => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }))
    : b.tools
  const payload: Record<string, any> = {
    model,
    messages,
    ...(tools?.length ? { tools, parallel_tool_calls: false } : {}),
    ...(b.tool_choice ? { tool_choice: b.tool_choice } : {}),
    ...(b.reasoning ? { reasoning: b.reasoning } : b.reasoning_effort ? { reasoning: { effort: b.reasoning_effort } } : {}),
    ...(b.response_format ? { response_format: b.response_format } : {}),
    ...(b.max_tokens || b.max_output_tokens ? { max_tokens: b.max_tokens || b.max_output_tokens } : {}),
  }

  const callOpenRouter = (tc: any) => realFetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(45_000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
      'HTTP-Referer': 'https://chatslide.ai',
      'X-Title': 'ChatSlide-Deck-Eval',
    },
    body: JSON.stringify({ ...payload, ...(tc ? { tool_choice: tc } : {}) }),
  })
  let r = await callOpenRouter(b.tool_choice)
  let text = await r.text()
  if (r.status === 400 && b.tool_choice === 'required' && text.toLowerCase().includes('tool_choice')) {
    r = await callOpenRouter('auto')
    text = await r.text()
  }
  if (!r.ok) {
    const low = text.toLowerCase()
    if (r.status === 429 || low.includes('rate limit') || low.includes('credits')) {
      throw new Error(`RATE_LIMIT: OpenRouter ${r.status}: ${text.slice(0, 240)}`)
    }
    return new Response(text, { status: r.status, headers: { 'Content-Type': 'application/json' } })
  }
  if (!isResponses) return new Response(text, { status: 200, headers: { 'Content-Type': 'application/json' } })

  const d = JSON.parse(text)
  const msg = d.choices?.[0]?.message || {}
  const calls = (msg.tool_calls || []).map((c: any, idx: number) => ({
    type: 'function_call',
    call_id: c.id || `call_or_${idx}`,
    name: c.function?.name || '',
    arguments: typeof c.function?.arguments === 'string' ? c.function.arguments : JSON.stringify(c.function?.arguments || {}),
  }))
  const output = calls.length
    ? calls
    : [{ type: 'message', content: [{ type: 'output_text', text: String(msg.content || '') }] }]
  return new Response(JSON.stringify({ output, usage: d.usage || {} }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

export function install(model: string) {
  const key = resolveOpenRouterKey()
  if (!key) throw new Error('OPENROUTER_API_KEY is not set in env or ~/.agents/.env.global')
  process.env.OPENAI_API_KEY = 'openrouter-eval-key'
  delete process.env.ANTHROPIC_API_KEY
  realFetch = globalThis.fetch
  globalThis.fetch = ((u: any, init?: any) => {
    const url = String(u?.url ?? u)
    if (!url.startsWith('https://api.openai.com/')) return realFetch(u, init)
    const b = JSON.parse(String(init?.body || '{}'))
    if (url.endsWith('/v1/responses')) return forwardToOpenRouter(model, key, b, true)
    if (url.endsWith('/v1/chat/completions')) return forwardToOpenRouter(model, key, b, false)
    throw new Error(`openrouter-eval: unsupported endpoint ${url}`)
  }) as typeof fetch
  process.stderr.write(`LLM_OPENROUTER_MODEL: routing OpenAI requests to OpenRouter (${model})\n`)
}
