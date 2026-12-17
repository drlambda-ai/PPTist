// Academic paper search: SciSpace first when SCISPACE_API_KEY is set; OpenAlex next; Crossref (free, no key) last.
// Since OpenAlex meters requests without a key by the caller's IP (a shared daily budget),
// every paper search from production came back empty and the chat cited web pages instead (6 of 6, 2026-11-14/15).
// SCISPACE_API_KEY and OPENALEX_API_KEY lift that; Crossref answers when upstream providers do not.
const SCISPACE_VERSION = '2026-10-19'
const SCISPACE_TIMEOUT_MS = 9000

export interface ScholarPaper {
  title: string
  year: number | string
  cited: number
  authors: string
  venue: string
  url: string
}

const stripDoiPrefix = (raw: string) => {
  const s = raw.trim()
  const lower = s.toLowerCase()
  for (const prefix of ['https://doi.org/', 'http://doi.org/', 'https://dx.doi.org/', 'http://dx.doi.org/', 'doi:']) {
    if (lower.startsWith(prefix)) return s.slice(prefix.length).trim()
  }
  return s
}

const stripHtmlTags = (raw: string) => {
  let out = ''
  let insideTag = false
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (ch === '<') {
      insideTag = true
    }
    else if (ch === '>' && insideTag) {
      insideTag = false
    }
    else if (!insideTag) {
      out += ch
    }
  }
  return out
}

const venueName = (val: unknown) => {
  if (typeof val === 'string') return val.trim()
  if (val && typeof val === 'object' && typeof (val as Record<string, unknown>).name === 'string') {
    return String((val as Record<string, unknown>).name).trim()
  }
  return ''
}

export const scispace = async (query: string): Promise<ScholarPaper[]> => {
  const key = (process.env.SCISPACE_API_KEY || '').trim()
  if (!key) return []
  const r = await fetch('https://api.scispace.com/v1/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'api-key': key,
      'SciSpace-Version': SCISPACE_VERSION,
    },
    body: JSON.stringify({ query, entity_type: 'paper', page: 1, page_size: 6 }),
    signal: AbortSignal.timeout(SCISPACE_TIMEOUT_MS),
  })
  if (!r.ok) throw new Error(`scispace ${r.status}`)
  const payload = (await r.json()) as { data?: unknown }
  const items = Array.isArray(payload?.data) ? payload.data : []
  return items.map((entry): ScholarPaper => {
    const w = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>
    const authorsObj = w.authors && typeof w.authors === 'object' ? w.authors as Record<string, unknown> : null
    const rawAuthors = Array.isArray(w.authors) ? w.authors : (Array.isArray(authorsObj?.data) ? authorsObj.data : [])
    const names = rawAuthors
      .map((a) => {
        if (typeof a === 'string') return a.trim()
        if (a && typeof a === 'object' && typeof (a as Record<string, unknown>).name === 'string') {
          return String((a as Record<string, unknown>).name).trim()
        }
        return ''
      })
      .filter((n) => n.length > 0)
    const doi = typeof w.doi === 'string' ? stripDoiPrefix(w.doi) : ''
    const doiUrl = doi ? `https://doi.org/${doi}` : ''
    const directYear = typeof w.year === 'boolean' ? 0 : Number(w.year)
    const pubDate = typeof w.published_at === 'string' ? w.published_at.trim() : ''
    const publishedAtYear = pubDate.length >= 4 ? Number(pubDate.slice(0, 4)) : 0
    const year: number | string = Number.isInteger(directYear) && directYear > 1000
      ? directYear
      : (Number.isInteger(publishedAtYear) && publishedAtYear > 1000 ? publishedAtYear : '')
    const venue = venueName(w.journal) || venueName(w.conference)
    const openUrl = typeof w.open_access_url === 'string' && w.open_access_url.trim()
      ? w.open_access_url.trim()
      : (typeof w.fulltext_url === 'string' ? w.fulltext_url.trim() : '')
    return {
      title: String(w.title || '').trim(),
      year,
      cited: Number(w.citation_count) || 0,
      authors: names.slice(0, 3).join(', ') + (names.length > 3 ? ' et al.' : ''),
      venue,
      url: doiUrl || openUrl,
    }
  }).filter(p => p.title)
}

export const openalex = async (query: string): Promise<ScholarPaper[]> => {
  const params = new URLSearchParams({ search: query, 'per-page': '6', select: 'display_name,publication_year,doi,authorships,primary_location,cited_by_count', mailto: 'contact@chatslide.ai', ...(process.env.OPENALEX_API_KEY ? { api_key: process.env.OPENALEX_API_KEY } : {}) })
  const r = await fetch(`https://api.openalex.org/works?${params}`)
  if (!r.ok) throw new Error(`openalex ${r.status}`)
  const works = ((await r.json()).results || []) as any[]
  return works.map(w => ({
    title: w.display_name, year: w.publication_year, cited: w.cited_by_count,
    authors: (w.authorships || []).slice(0, 3).map((a: any) => a.author?.display_name).filter(Boolean).join(', ') + ((w.authorships || []).length > 3 ? ' et al.' : ''),
    venue: w.primary_location?.source?.display_name || '', url: w.doi || w.primary_location?.landing_page_url || '',
  })).filter(p => p.title)
}

export const crossref = async (query: string): Promise<ScholarPaper[]> => {
  const params = new URLSearchParams({ 'query.bibliographic': query, rows: '6', filter: 'type:journal-article', select: 'title,author,issued,container-title,DOI,is-referenced-by-count', mailto: 'contact@chatslide.ai' })
  const r = await fetch(`https://api.crossref.org/works?${params}`)
  if (!r.ok) throw new Error(`crossref ${r.status}`)
  const items = ((await r.json()).message?.items || []) as any[]
  return items.map(w => ({
    title: stripHtmlTags(String(w.title?.[0] || '')), year: w.issued?.['date-parts']?.[0]?.[0] || '', cited: w['is-referenced-by-count'] || 0,
    authors: (w.author || []).slice(0, 3).map((a: any) => [a.given, a.family].filter(Boolean).join(' ') || a.name).filter(Boolean).join(', ') + ((w.author || []).length > 3 ? ' et al.' : ''),
    venue: String(w['container-title']?.[0] || ''), url: w.DOI ? `https://doi.org/${w.DOI}` : '',
  })).filter(p => p.title)
}

export const scholarOnce = async (query: string): Promise<{ papers: ScholarPaper[] }> => {
  if ((process.env.SCISPACE_API_KEY || '').trim()) {
    const sci = await scispace(query).catch((e) => {
      console.error('[research] SciSpace failed, using OpenAlex:', String(e?.message || e).slice(0, 160))
      return null
    })
    if (sci?.length) return { papers: sci }
  }
  const found = await openalex(query).catch((e) => {
    console.error('[research] OpenAlex failed, using Crossref:', String(e?.message || e).slice(0, 160)) // a quota or outage must show in the logs
    return null
  })
  return { papers: found?.length ? found : await crossref(query).catch(() => found ?? []) } // an empty answer too: no match, or a quota
}
