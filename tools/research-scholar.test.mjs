/* eslint-env node */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import process from 'node:process'
import { scispace, scholarOnce } from '../api/_scholar.ts'

const makeResponse = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
})

const openAlexPayload = {
  results: [
    {
      display_name: 'OpenAlex Fallback Paper',
      publication_year: 2024,
      cited_by_count: 42,
      doi: 'https://doi.org/10.1000/openalex-fallback',
      authorships: [{ author: { display_name: 'Ada Lovelace' } }],
      primary_location: { source: { display_name: 'Journal of Fallback' } },
    },
  ],
}

const crossrefPayload = {
  message: {
    items: [
      {
        title: ['<i>Crossref</i> Last-Resort <b>Paper</b>'],
        issued: { 'date-parts': [[2022]] },
        'is-referenced-by-count': 7,
        author: [{ given: 'Alan', family: 'Turing' }],
        'container-title': ['Annals of Fallback'],
        DOI: '10.1000/crossref-fallback',
      },
    ],
  },
}

test('SciSpace success path maps fields accurately and skips OpenAlex', async () => {
  const prevFetch = globalThis.fetch
  const prevKey = process.env.SCISPACE_API_KEY
  const calls = []
  process.env.SCISPACE_API_KEY = 'test-scispace-key'
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init })
    return makeResponse(200, {
      object: 'list',
      data: [
        {
          object: 'paper',
          id: 'pap_1',
          title: 'Attention Mechanism Survey',
          doi: '10.1007/s10994-026-07131-w',
          year: 2026,
          citation_count: 17,
          open_access_url: 'https://example.org/oa.pdf',
          journal: { object: 'journal', name: 'Machine Learning' },
          conference: null,
          authors: {
            object: 'list',
            data: [
              { name: 'Alice Smith' },
              { name: 'Bob Jones' },
              { name: 'Carol Lee' },
              { name: 'Dan Kim' },
            ],
            total: 4,
          },
        },
        {
          object: 'paper',
          id: 'pap_2',
          title: 'Conference Paper Without Year',
          doi: 'doi: 10.5555/conf-1',
          year: true,
          published_at: ' 2025-04-12',
          citation_count: 3,
          open_access_url: 'https://example.org/conf.pdf',
          journal: '   ',
          conference: { name: 'NeurIPS' },
          authors: { object: 'list', data: [{ name: 'Eve Patel' }], total: 1 },
        },
      ],
      total: 2,
    })
  }
  try {
    const res = await scholarOnce('transformer attention')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, 'https://api.scispace.com/v1/search')
    assert.equal(calls[0].init.method, 'POST')
    assert.equal(calls[0].init.headers['api-key'], 'test-scispace-key')
    assert.equal(calls[0].init.headers['SciSpace-Version'], '2026-10-19')
    assert.deepEqual(res.papers, [
      {
        title: 'Attention Mechanism Survey',
        year: 2026,
        cited: 17,
        authors: 'Alice Smith, Bob Jones, Carol Lee et al.',
        venue: 'Machine Learning',
        url: 'https://doi.org/10.1007/s10994-026-07131-w',
      },
      {
        title: 'Conference Paper Without Year',
        year: 2025,
        cited: 3,
        authors: 'Eve Patel',
        venue: 'NeurIPS',
        url: 'https://doi.org/10.5555/conf-1',
      },
    ])
  }
  finally {
    globalThis.fetch = prevFetch
    if (prevKey === undefined) delete process.env.SCISPACE_API_KEY
    else process.env.SCISPACE_API_KEY = prevKey
  }
})

test('SciSpace HTTP 402 falls back cleanly to OpenAlex', async () => {
  const prevFetch = globalThis.fetch
  const prevKey = process.env.SCISPACE_API_KEY
  const urls = []
  process.env.SCISPACE_API_KEY = 'test-scispace-key'
  globalThis.fetch = async (url) => {
    const u = String(url)
    urls.push(u)
    if (u.startsWith('https://api.scispace.com/')) return makeResponse(402, { error: { code: 'payment_required' } })
    if (u.startsWith('https://api.openalex.org/')) return makeResponse(200, openAlexPayload)
    throw new Error(`unexpected fetch ${u}`)
  }
  try {
    const res = await scholarOnce('transformer attention')
    assert.equal(urls.length, 2)
    assert.ok(urls[0].startsWith('https://api.scispace.com/'))
    assert.ok(urls[1].startsWith('https://api.openalex.org/'))
    assert.equal(res.papers.length, 1)
    assert.equal(res.papers[0].title, 'OpenAlex Fallback Paper')
    assert.equal(res.papers[0].authors, 'Ada Lovelace')
  }
  finally {
    globalThis.fetch = prevFetch
    if (prevKey === undefined) delete process.env.SCISPACE_API_KEY
    else process.env.SCISPACE_API_KEY = prevKey
  }
})

test('SciSpace network error and empty results fall back cleanly to OpenAlex and Crossref', async () => {
  const prevFetch = globalThis.fetch
  const prevKey = process.env.SCISPACE_API_KEY
  process.env.SCISPACE_API_KEY = 'test-scispace-key'
  try {
    globalThis.fetch = async (url) => {
      const u = String(url)
      if (u.startsWith('https://api.scispace.com/')) throw new Error('network timeout')
      if (u.startsWith('https://api.openalex.org/')) return makeResponse(200, openAlexPayload)
      throw new Error(`unexpected fetch ${u}`)
    }
    const errFallback = await scholarOnce('transformer attention')
    assert.equal(errFallback.papers[0].title, 'OpenAlex Fallback Paper')

    globalThis.fetch = async (url) => {
      const u = String(url)
      if (u.startsWith('https://api.scispace.com/')) return makeResponse(200, { object: 'list', data: [], total: 0 })
      if (u.startsWith('https://api.openalex.org/')) return makeResponse(503, {})
      if (u.startsWith('https://api.crossref.org/')) return makeResponse(200, crossrefPayload)
      throw new Error(`unexpected fetch ${u}`)
    }
    const crossrefFallback = await scholarOnce('transformer attention')
    assert.equal(crossrefFallback.papers[0].title, 'Crossref Last-Resort Paper')
    assert.equal(crossrefFallback.papers[0].authors, 'Alan Turing')
  }
  finally {
    globalThis.fetch = prevFetch
    if (prevKey === undefined) delete process.env.SCISPACE_API_KEY
    else process.env.SCISPACE_API_KEY = prevKey
  }
})

test('Missing SCISPACE_API_KEY skips SciSpace and goes straight to OpenAlex', async () => {
  const prevFetch = globalThis.fetch
  const prevKey = process.env.SCISPACE_API_KEY
  const urls = []
  delete process.env.SCISPACE_API_KEY
  globalThis.fetch = async (url) => {
    const u = String(url)
    urls.push(u)
    if (u.startsWith('https://api.openalex.org/')) return makeResponse(200, openAlexPayload)
    throw new Error(`unexpected fetch ${u}`)
  }
  try {
    assert.deepEqual(await scispace('transformer'), [])
    const res = await scholarOnce('transformer attention')
    assert.equal(urls.length, 1)
    assert.ok(urls[0].startsWith('https://api.openalex.org/'))
    assert.equal(res.papers[0].title, 'OpenAlex Fallback Paper')
  }
  finally {
    globalThis.fetch = prevFetch
    if (prevKey === undefined) delete process.env.SCISPACE_API_KEY
    else process.env.SCISPACE_API_KEY = prevKey
  }
})
