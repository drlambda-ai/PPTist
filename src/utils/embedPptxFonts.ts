// the browser bundle, untyped: jszip's own .d.ts references Node's types, which retypes every setTimeout in the app
// @ts-expect-error no declaration for the bundle path
import JSZipBundle from 'jszip/dist/jszip.min.js'

interface ZipEntry {
  async(type: 'string'): Promise<string>
  async(type: 'uint8array'): Promise<Uint8Array>
}

export interface PptxZip {
  forEach(cb: (relativePath: string, file: ZipEntry) => void): void
  file(name: string): ZipEntry | null
  file(name: string, data: string | Uint8Array): PptxZip
  generateAsync(options: { type: 'blob' | 'arraybuffer', compression?: 'DEFLATE' | 'STORE' }): Promise<Blob>
}

const JSZip = JSZipBundle as { loadAsync(buf: ArrayBuffer): Promise<PptxZip> }

export interface EmbeddableFontVariants {
  regular?: Uint8Array
  bold?: Uint8Array
  italic?: Uint8Array
  boldItalic?: Uint8Array
}

export interface EmbeddableFontFamily {
  typeface: string
  variants: EmbeddableFontVariants
  pitchFamily?: number
  charset?: number
}

export interface TtfMetadata {
  panose: Uint8Array
  panoseHex: string
  weight: number
  italic: boolean
  fsType: number
  unicodeRange: [number, number, number, number]
  codePageRange: [number, number]
  checkSumAdjustment: number
  familyName: string
  styleName: string
  versionName: string
  fullName: string
}

const FONT_REL_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/font'
const FNTDATA_CONTENT_TYPE = 'application/x-fontdata'
const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
const EOT_VERSION_2_2 = 0x00020002
const EOT_MAGIC_NUMBER = 0x504C
const EOT_DEFAULT_CHARSET = 0x01
const EOT_FIXED_HEADER_BYTES = 82

const readAsciiTag = (bytes: Uint8Array, offset: number): string => {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3],
  )
}

const findSfntTables = (bytes: Uint8Array): Map<string, { offset: number; length: number }> => {
  const tables = new Map<string, { offset: number; length: number }>()
  if (bytes.byteLength < 12) return tables
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const numTables = view.getUint16(4, false)
  for (let i = 0; i < numTables; i++) {
    const recOffset = 12 + i * 16
    if (recOffset + 16 > bytes.byteLength) break
    const tag = readAsciiTag(bytes, recOffset)
    const offset = view.getUint32(recOffset + 8, false)
    const length = view.getUint32(recOffset + 12, false)
    if (offset + length <= bytes.byteLength) {
      tables.set(tag, { offset, length })
    }
  }
  return tables
}

const decodeUtf16Be = (bytes: Uint8Array, offset: number, length: number): string => {
  let out = ''
  for (let i = 0; i + 1 < length; i += 2) {
    out += String.fromCharCode((bytes[offset + i] << 8) | bytes[offset + i + 1])
  }
  return out
}

const decodeMacRomanAscii = (bytes: Uint8Array, offset: number, length: number): string => {
  let out = ''
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[offset + i])
  }
  return out
}

const readNameRecords = (bytes: Uint8Array, table: { offset: number; length: number }): Map<number, string> => {
  const names = new Map<number, string>()
  if (table.length < 6) return names
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const count = view.getUint16(table.offset + 2, false)
  const stringOffset = table.offset + view.getUint16(table.offset + 4, false)

  // Prefer Windows Unicode BMP English (platform 3, enc 1, lang 0x0409) over Mac fallback
  const priority = new Map<number, number>()
  for (let i = 0; i < count; i++) {
    const rec = table.offset + 6 + i * 12
    if (rec + 12 > table.offset + table.length) break
    const platformId = view.getUint16(rec, false)
    const encodingId = view.getUint16(rec + 2, false)
    const languageId = view.getUint16(rec + 4, false)
    const nameId = view.getUint16(rec + 6, false)
    const length = view.getUint16(rec + 8, false)
    const relOffset = view.getUint16(rec + 10, false)
    const absOffset = stringOffset + relOffset
    if (absOffset + length > bytes.byteLength) continue

    let score = 0
    let text = ''
    if (platformId === 3 && (encodingId === 1 || encodingId === 10)) {
      score = languageId === 0x0409 ? 3 : 2
      text = decodeUtf16Be(bytes, absOffset, length)
    }
    else if (platformId === 1 && encodingId === 0) {
      score = languageId === 0 ? 1 : 0
      text = decodeMacRomanAscii(bytes, absOffset, length)
    }
    else {
      continue
    }

    if (text && score >= (priority.get(nameId) ?? -1)) {
      names.set(nameId, text)
      priority.set(nameId, score)
    }
  }
  return names
}

const toPanoseHex = (panose: Uint8Array): string => {
  let hex = ''
  for (let i = 0; i < 10; i++) {
    hex += (panose[i] ?? 0).toString(16).toUpperCase().padStart(2, '0')
  }
  return hex
}

export const readTtfMetadata = (ttfBytes: Uint8Array, fallbackFamily = 'Inter'): TtfMetadata => {
  const tables = findSfntTables(ttfBytes)
  const view = new DataView(ttfBytes.buffer, ttfBytes.byteOffset, ttfBytes.byteLength)

  const panose = new Uint8Array(10)
  let weight = 400
  let italic = false
  let fsType = 0
  const unicodeRange: [number, number, number, number] = [0, 0, 0, 0]
  const codePageRange: [number, number] = [0, 0]
  let checkSumAdjustment = 0

  const os2 = tables.get('OS/2')
  if (os2 && os2.length >= 68) {
    weight = view.getUint16(os2.offset + 4, false)
    fsType = view.getUint16(os2.offset + 8, false)
    for (let i = 0; i < 10; i++) {
      panose[i] = ttfBytes[os2.offset + 32 + i]
    }
    unicodeRange[0] = view.getUint32(os2.offset + 42, false)
    unicodeRange[1] = view.getUint32(os2.offset + 46, false)
    unicodeRange[2] = view.getUint32(os2.offset + 50, false)
    unicodeRange[3] = view.getUint32(os2.offset + 54, false)
    const fsSelection = view.getUint16(os2.offset + 62, false)
    italic = (fsSelection & 0x0001) !== 0
    if (os2.length >= 86) {
      codePageRange[0] = view.getUint32(os2.offset + 78, false)
      codePageRange[1] = view.getUint32(os2.offset + 82, false)
    }
  }

  const head = tables.get('head')
  if (head && head.length >= 12) {
    checkSumAdjustment = view.getUint32(head.offset + 8, false)
  }

  const nameTable = tables.get('name')
  const names = nameTable ? readNameRecords(ttfBytes, nameTable) : new Map<number, string>()
  const familyName = names.get(1) || fallbackFamily
  const styleName = names.get(2) || (weight >= 700 ? (italic ? 'Bold Italic' : 'Bold') : (italic ? 'Italic' : 'Regular'))
  const versionName = names.get(5) || 'Version 1.0'
  const fullName = names.get(4) || `${familyName} ${styleName}`

  return {
    panose,
    panoseHex: toPanoseHex(panose),
    weight,
    italic,
    fsType,
    unicodeRange,
    codePageRange,
    checkSumAdjustment,
    familyName,
    styleName,
    versionName,
    fullName,
  }
}

const encodeUtf16LeField = (value: string): Uint8Array => {
  const byteLen = value.length * 2
  const out = new Uint8Array(2 + byteLen + 2)
  const view = new DataView(out.buffer)
  view.setUint16(0, byteLen, true)
  for (let i = 0; i < value.length; i++) {
    view.setUint16(2 + i * 2, value.charCodeAt(i), true)
  }
  // Trailing 2-byte zero padding (Padding2..Padding5)
  view.setUint16(2 + byteLen, 0, true)
  return out
}

/**
 * Wrap raw TrueType font bytes in an uncompressed EOT v0x00020002 container
 * (Flags = 0, MagicNumber = 0x504C) compatible with PowerPoint and LibreOffice.
 */
export const wrapTtfAsEot = (ttfBytes: Uint8Array, fallbackFamily = 'Inter'): { eot: Uint8Array; meta: TtfMetadata } => {
  const meta = readTtfMetadata(ttfBytes, fallbackFamily)
  const familyField = encodeUtf16LeField(meta.familyName)
  const styleField = encodeUtf16LeField(meta.styleName)
  const versionField = encodeUtf16LeField(meta.versionName)
  const fullNameField = encodeUtf16LeField(meta.fullName)

  // v0x00020001+ RootStringSize(2) + v0x00020002 RootStringCheckSum(4),
  // EUDCCodePage(4), Padding6(2), SignatureSize(2), EUDCFlags(4), EUDCFontSize(4) = 22 bytes
  const v22TailSize = 22
  const headerSize = EOT_FIXED_HEADER_BYTES
    + familyField.byteLength
    + styleField.byteLength
    + versionField.byteLength
    + fullNameField.byteLength
    + v22TailSize
  const totalSize = headerSize + ttfBytes.byteLength

  const eot = new Uint8Array(totalSize)
  const view = new DataView(eot.buffer)

  view.setUint32(0, totalSize, true)
  view.setUint32(4, ttfBytes.byteLength, true)
  view.setUint32(8, EOT_VERSION_2_2, true)
  view.setUint32(12, 0, true) // Flags = 0 (uncompressed, un-obfuscated)
  eot.set(meta.panose, 16)
  eot[26] = EOT_DEFAULT_CHARSET
  eot[27] = meta.italic ? 1 : 0
  view.setUint32(28, meta.weight, true)
  view.setUint16(32, meta.fsType, true)
  view.setUint16(34, EOT_MAGIC_NUMBER, true)
  view.setUint32(36, meta.unicodeRange[0], true)
  view.setUint32(40, meta.unicodeRange[1], true)
  view.setUint32(44, meta.unicodeRange[2], true)
  view.setUint32(48, meta.unicodeRange[3], true)
  view.setUint32(52, meta.codePageRange[0], true)
  view.setUint32(56, meta.codePageRange[1], true)
  view.setUint32(60, meta.checkSumAdjustment, true)
  // Bytes 64..79: Reserved[4] = 0; Bytes 80..81: Padding1 = 0

  let cursor = EOT_FIXED_HEADER_BYTES
  eot.set(familyField, cursor); cursor += familyField.byteLength
  eot.set(styleField, cursor); cursor += styleField.byteLength
  eot.set(versionField, cursor); cursor += versionField.byteLength
  eot.set(fullNameField, cursor); cursor += fullNameField.byteLength

  // RootStringSize = 0
  view.setUint16(cursor, 0, true); cursor += 2
  // RootStringCheckSum = 0x504C (empty root string seed)
  view.setUint32(cursor, EOT_MAGIC_NUMBER, true); cursor += 4
  // EUDCCodePage = 1252 (Windows Latin-1)
  view.setUint32(cursor, 1252, true); cursor += 4
  // Padding6 = 0, SignatureSize = 0, EUDCFlags = 0, EUDCFontSize = 0
  view.setUint16(cursor, 0, true); cursor += 2
  view.setUint16(cursor, 0, true); cursor += 2
  view.setUint32(cursor, 0, true); cursor += 4
  view.setUint32(cursor, 0, true); cursor += 4

  eot.set(ttfBytes, cursor)
  return { eot, meta }
}

export const findUsedFontFamiliesInZip = async (zip: PptxZip, typefaces: string[]): Promise<Set<string>> => {
  const remaining = new Map<string, string>()
  for (const tf of typefaces) {
    if (tf) remaining.set(tf.toLowerCase(), tf)
  }
  const found = new Set<string>()
  if (remaining.size === 0) return found

  const candidates: string[] = []
  zip.forEach((relPath: string) => {
    if (
      relPath.endsWith('.xml')
      && (
        relPath === 'ppt/presentation.xml'
        || relPath.startsWith('ppt/slides/slide')
        || relPath.startsWith('ppt/slideLayouts/')
        || relPath.startsWith('ppt/slideMasters/')
        || relPath.startsWith('ppt/theme/')
        || relPath.startsWith('ppt/charts/')
        || relPath.startsWith('ppt/notesSlides/')
      )
    ) {
      candidates.push(relPath)
    }
  })

  for (const relPath of candidates) {
    if (remaining.size === 0) break
    const file = zip.file(relPath)
    if (!file) continue
    const xml = await file.async('string')
    const lowerXml = xml.toLowerCase()
    for (const [lowerName, original] of Array.from(remaining.entries())) {
      if (lowerXml.includes(`typeface="${lowerName}"`)) {
        found.add(original)
        remaining.delete(lowerName)
      }
    }
  }
  return found
}

export const pptxUsesFontFamily = async (zip: PptxZip, typeface: string): Promise<boolean> => {
  const used = await findUsedFontFamiliesInZip(zip, [typeface])
  return used.has(typeface)
}

const findMaxRelId = (relsXml: string): number => {
  let maxId = 0
  let searchFrom = 0
  while (searchFrom < relsXml.length) {
    const idx = relsXml.indexOf('Id="rId', searchFrom)
    if (idx === -1) break
    const numStart = idx + 7
    let numEnd = numStart
    while (numEnd < relsXml.length) {
      const ch = relsXml.charCodeAt(numEnd)
      if (ch < 48 || ch > 57) break
      numEnd++
    }
    if (numEnd > numStart) {
      const parsed = Number(relsXml.slice(numStart, numEnd))
      if (Number.isFinite(parsed) && parsed > maxId) maxId = parsed
    }
    searchFrom = numEnd + 1
  }
  return maxId
}

const findNextFontIndex = (zip: PptxZip): number => {
  let maxIdx = 0
  zip.forEach((relPath: string) => {
    if (!relPath.startsWith('ppt/fonts/font') || !relPath.endsWith('.fntdata')) return
    const numStr = relPath.slice('ppt/fonts/font'.length, -'.fntdata'.length)
    const parsed = Number(numStr)
    if (Number.isInteger(parsed) && parsed > maxIdx) maxIdx = parsed
  })
  return maxIdx + 1
}

const ensureFntdataContentType = (contentTypesXml: string): string => {
  const lower = contentTypesXml.toLowerCase()
  if (lower.includes('extension="fntdata"')) return contentTypesXml
  const entry = `<Default Extension="fntdata" ContentType="${FNTDATA_CONTENT_TYPE}"/>`
  const overrideIdx = contentTypesXml.indexOf('<Override ')
  if (overrideIdx !== -1) {
    return contentTypesXml.slice(0, overrideIdx) + entry + contentTypesXml.slice(overrideIdx)
  }
  const closeIdx = contentTypesXml.lastIndexOf('</Types>')
  if (closeIdx !== -1) {
    return contentTypesXml.slice(0, closeIdx) + entry + contentTypesXml.slice(closeIdx)
  }
  return contentTypesXml
}

const ensureEmbedTrueTypeFontsAttr = (presXml: string): string => {
  const openStart = presXml.indexOf('<p:presentation')
  if (openStart === -1) return presXml
  const openEnd = presXml.indexOf('>', openStart)
  if (openEnd === -1) return presXml
  const openTag = presXml.slice(openStart, openEnd)
  if (openTag.includes('embedTrueTypeFonts="1"') || openTag.includes('embedTrueTypeFonts="true"')) {
    return presXml
  }
  if (openTag.includes('embedTrueTypeFonts="0"')) {
    const updatedTag = openTag.split('embedTrueTypeFonts="0"').join('embedTrueTypeFonts="1"')
    return presXml.slice(0, openStart) + updatedTag + presXml.slice(openEnd)
  }
  if (openTag.includes('embedTrueTypeFonts="false"')) {
    const updatedTag = openTag.split('embedTrueTypeFonts="false"').join('embedTrueTypeFonts="1"')
    return presXml.slice(0, openStart) + updatedTag + presXml.slice(openEnd)
  }
  return presXml.slice(0, openEnd) + ' embedTrueTypeFonts="1"' + presXml.slice(openEnd)
}

const insertEmbeddedFontNodes = (presXml: string, fontNodesXml: string): string => {
  const selfClosing = '<p:embeddedFontLst/>'
  const selfClosingIdx = presXml.indexOf(selfClosing)
  if (selfClosingIdx !== -1) {
    return (
      presXml.slice(0, selfClosingIdx)
      + `<p:embeddedFontLst>${fontNodesXml}</p:embeddedFontLst>`
      + presXml.slice(selfClosingIdx + selfClosing.length)
    )
  }
  const existingClose = presXml.indexOf('</p:embeddedFontLst>')
  if (existingClose !== -1) {
    return presXml.slice(0, existingClose) + fontNodesXml + presXml.slice(existingClose)
  }
  const wrapped = `<p:embeddedFontLst>${fontNodesXml}</p:embeddedFontLst>`
  const anchorTags = [
    '<p:custShowLst',
    '<p:photoAlbum',
    '<p:custDataLst',
    '<p:kinsoku',
    '<p:defaultTextStyle',
    '<p:modifyVerifier',
    '<p:extLst',
    '</p:presentation>',
  ]
  for (const anchor of anchorTags) {
    const idx = presXml.indexOf(anchor)
    if (idx !== -1) {
      return presXml.slice(0, idx) + wrapped + presXml.slice(idx)
    }
  }
  return presXml
}

const escapeXmlAttr = (value: string): string => {
  return value
    .split('&').join('&amp;')
    .split('"').join('&quot;')
    .split('<').join('&lt;')
    .split('>').join('&gt;')
}

/**
 * Embed the provided TrueType font families into a JSZip-loaded PPTX package
 * whenever those families are referenced in slide/master/layout/theme XML.
 */
export const embedFontsInPptxZip = async (
  zip: PptxZip,
  families: EmbeddableFontFamily[],
  preDetectedTypefaces?: Set<string>,
): Promise<{ embedded: string[] }> => {
  const presFile = zip.file('ppt/presentation.xml')
  const relsFile = zip.file('ppt/_rels/presentation.xml.rels')
  const ctFile = zip.file('[Content_Types].xml')
  if (!presFile || !relsFile || !ctFile) {
    return { embedded: [] }
  }

  let presXml = await presFile.async('string')
  let relsXml = await relsFile.async('string')
  let ctXml = await ctFile.async('string')

  const usedSet = preDetectedTypefaces ?? await findUsedFontFamiliesInZip(
    zip,
    families.map(f => f.typeface),
  )

  let nextRelId = findMaxRelId(relsXml) + 1
  let nextFontIdx = findNextFontIndex(zip)

  const newRels: string[] = []
  const newFontNodes: string[] = []
  const embedded: string[] = []

  const variantSpecs: Array<{ key: keyof EmbeddableFontVariants; tag: string }> = [
    { key: 'regular', tag: 'p:regular' },
    { key: 'bold', tag: 'p:bold' },
    { key: 'italic', tag: 'p:italic' },
    { key: 'boldItalic', tag: 'p:boldItalic' },
  ]

  for (const family of families) {
    if (!family.typeface) continue
    const alreadyEmbedded = presXml.toLowerCase().includes(`<p:font typeface="${family.typeface.toLowerCase()}"`)
    if (alreadyEmbedded) continue

    if (!usedSet.has(family.typeface)) continue

    const variantTags: string[] = []
    let panoseHex = '020B0503030202020204'

    for (const spec of variantSpecs) {
      const ttfBytes = family.variants[spec.key]
      if (!ttfBytes || ttfBytes.byteLength === 0) continue

      const { eot, meta } = wrapTtfAsEot(ttfBytes, family.typeface)
      if (spec.key === 'regular' || variantTags.length === 0) {
        panoseHex = meta.panoseHex
      }

      const fontFilename = `font${nextFontIdx++}.fntdata`
      const relId = `rId${nextRelId++}`

      zip.file(`ppt/fonts/${fontFilename}`, eot)
      newRels.push(
        `<Relationship Id="${relId}" Type="${FONT_REL_TYPE}" Target="fonts/${fontFilename}"/>`,
      )
      variantTags.push(`<${spec.tag} r:id="${relId}"/>`)
    }

    if (variantTags.length === 0) continue

    const pitchFamily = family.pitchFamily ?? 34
    const charset = family.charset ?? 0
    newFontNodes.push(
      `<p:embeddedFont>`
      + `<p:font typeface="${escapeXmlAttr(family.typeface)}" panose="${panoseHex}" pitchFamily="${pitchFamily}" charset="${charset}"/>`
      + variantTags.join('')
      + `</p:embeddedFont>`,
    )
    embedded.push(family.typeface)
  }

  if (embedded.length === 0) {
    return { embedded: [] }
  }

  const relsClose = relsXml.lastIndexOf('</Relationships>')
  if (relsClose !== -1) {
    relsXml = relsXml.slice(0, relsClose) + newRels.join('') + relsXml.slice(relsClose)
  }

  ctXml = ensureFntdataContentType(ctXml)
  presXml = ensureEmbedTrueTypeFontsAttr(presXml)
  presXml = insertEmbeddedFontNodes(presXml, newFontNodes.join(''))

  zip.file('[Content_Types].xml', ctXml)
  zip.file('ppt/_rels/presentation.xml.rels', relsXml)
  zip.file('ppt/presentation.xml', presXml)

  return { embedded }
}

/**
 * Post-process an exported PPTX Blob to embed fonts (currently Inter) only when
 * the presentation actually references them.
 */
export const embedFontsInPptxBlob = async (
  blob: Blob,
  typefaces: string[],
  loadFamilies: () => Promise<EmbeddableFontFamily[]>,
): Promise<Blob> => {
  const buf = await blob.arrayBuffer()
  const zip = await JSZip.loadAsync(buf)

  const used = await findUsedFontFamiliesInZip(zip, typefaces)
  if (used.size === 0) return blob

  const families = await loadFamilies()
  const { embedded } = await embedFontsInPptxZip(zip, families, used)
  if (embedded.length === 0) return blob

  const out = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
  return new Blob([out], { type: PPTX_MIME })
}
