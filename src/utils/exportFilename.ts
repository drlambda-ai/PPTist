const UNSAFE_FILENAME_CHARS = new Set([':', '"', '/', '\\', '?', '*', '<', '>', '|'])
const WINDOWS_RESERVED_NAMES = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
])

const isDisallowedControlOrBidi = (cp: number): boolean =>
  cp < 32 ||
  cp === 127 ||
  (cp >= 0x80 && cp <= 0x9f) ||
  (cp >= 0x202a && cp <= 0x202e) ||
  (cp >= 0x2066 && cp <= 0x2069)

const utf8ByteLength = (str: string): number => {
  let bytes = 0
  for (const ch of str) {
    const cp = ch.codePointAt(0) || 0
    if (cp <= 0x7f) bytes += 1
    else if (cp <= 0x7ff) bytes += 2
    else if (cp <= 0xffff) bytes += 3
    else bytes += 4
  }
  return bytes
}

const isWhitespaceChar = (ch: string): boolean => ch.trim().length === 0

const stripOuterSpacesAndDots = (str: string): string => {
  let start = 0
  let end = str.length
  while (start < end && (str[start] === ' ' || str[start] === '.')) start++
  while (end > start && (str[end - 1] === ' ' || str[end - 1] === '.')) end--
  return str.slice(start, end)
}

const truncateFilenameStem = (stem: string, maxChars: number, maxUtf8Bytes: number): string => {
  const chars = Array.from(stem)
  if (chars.length <= maxChars && utf8ByteLength(stem) <= maxUtf8Bytes) {
    return stem
  }

  const kept: string[] = []
  let bytes = 0
  for (const ch of chars) {
    if (kept.length >= maxChars) break
    const chBytes = utf8ByteLength(ch)
    if (bytes + chBytes > maxUtf8Bytes) break
    kept.push(ch)
    bytes += chBytes
  }

  let cut = kept.join('')
  const lastSpace = cut.lastIndexOf(' ')
  if (lastSpace >= Math.floor(cut.length * 0.6)) {
    cut = cut.slice(0, lastSpace)
  }
  return stripOuterSpacesAndDots(cut)
}

const sanitizeExt = (ext: string): string => {
  let out = ''
  for (const ch of String(ext || '').trim().toLowerCase()) {
    const code = ch.charCodeAt(0)
    const isAlphaNum = (code >= 48 && code <= 57) || (code >= 97 && code <= 122)
    if (isAlphaNum) out += ch
  }
  return out
}

export const sanitizeExportFilenameStem = (
  rawTitle: string | null | undefined,
  fallback = 'presentation',
  maxChars = 100,
  maxUtf8Bytes = 180,
): string => {
  const input = String(rawTitle || '')
  let normalized = ''
  let prevSpace = false

  for (const ch of input) {
    const cp = ch.codePointAt(0) || 0
    if (isDisallowedControlOrBidi(cp)) {
      if (cp < 32 && !prevSpace && normalized.length > 0) {
        normalized += ' '
        prevSpace = true
      }
      continue
    }
    if (UNSAFE_FILENAME_CHARS.has(ch) || isWhitespaceChar(ch)) {
      if (!prevSpace && normalized.length > 0) {
        normalized += ' '
        prevSpace = true
      }
      continue
    }
    normalized += ch
    prevSpace = false
  }

  while (normalized.includes('..')) {
    normalized = normalized.split('..').join('.')
  }

  let stem = stripOuterSpacesAndDots(normalized)
  stem = truncateFilenameStem(stem, maxChars, maxUtf8Bytes)

  if (!stem) return fallback

  const baseForReservedCheck = stem.split('.')[0].trim().toUpperCase()
  if (WINDOWS_RESERVED_NAMES.has(baseForReservedCheck)) {
    stem = truncateFilenameStem(`deck_${stem}`, maxChars, maxUtf8Bytes) || fallback
  }

  return stem
}

export const resolveExportTitle = (
  hostTitle: string | null | undefined,
  storeTitle: string | null | undefined,
): string => {
  const fromHost = String(hostTitle || '').trim()
  if (fromHost) return fromHost
  return String(storeTitle || '').trim()
}

export const buildExportFilename = (
  rawTitle: string | null | undefined,
  ext: string,
  fallback = 'presentation',
): string => {
  const stem = sanitizeExportFilenameStem(rawTitle, fallback)
  const cleanExt = sanitizeExt(ext)
  return cleanExt ? `${stem}.${cleanExt}` : stem
}
