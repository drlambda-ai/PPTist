import interRegularUrl from '@/assets/fonts/embed/Inter-Regular.ttf'
import interBoldUrl from '@/assets/fonts/embed/Inter-Bold.ttf'
import interItalicUrl from '@/assets/fonts/embed/Inter-Italic.ttf'
import interBoldItalicUrl from '@/assets/fonts/embed/Inter-BoldItalic.ttf'
import type { EmbeddableFontFamily } from '@/utils/embedPptxFonts'

let cachedInterFamilyPromise: Promise<EmbeddableFontFamily> | null = null

const fetchFontBytes = async (url: string): Promise<Uint8Array | undefined> => {
  try {
    const res = await fetch(url)
    if (!res.ok) return undefined
    const buf = await res.arrayBuffer()
    return buf.byteLength > 0 ? new Uint8Array(buf) : undefined
  }
  catch {
    return undefined
  }
}

export const loadInterFontFamily = (): Promise<EmbeddableFontFamily> => {
  if (!cachedInterFamilyPromise) {
    cachedInterFamilyPromise = (async () => {
      const [regular, bold, italic, boldItalic] = await Promise.all([
        fetchFontBytes(interRegularUrl),
        fetchFontBytes(interBoldUrl),
        fetchFontBytes(interItalicUrl),
        fetchFontBytes(interBoldItalicUrl),
      ])
      if (!regular || !bold || !italic || !boldItalic) {
        cachedInterFamilyPromise = null
      }
      return {
        typeface: 'Inter',
        pitchFamily: 34,
        charset: 0,
        variants: { regular, bold, italic, boldItalic },
      }
    })().catch((err) => {
      cachedInterFamilyPromise = null
      throw err
    })
  }
  return cachedInterFamilyPromise
}
