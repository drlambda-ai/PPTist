import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { PPTElement, Slide } from '@/types/slides'
import {
  extractSlideOutline,
  getRemixLayoutIds,
  hasNonReflowableElements,
  LAYOUT_NAME_KEYS,
  reflowSlideToLayout,
  type SlideOutline,
} from '@/configs/layouts'
import { stripHtmlTags } from '@/utils/plainText'
import { t } from '@/i18n'
import message from '@/utils/message'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'

interface RemixSnapshot {
  outline: SlideOutline
  cursor: number
  appliedSignature: string
}

const remixCache = new Map<string, RemixSnapshot>()

const isImportedFlatSlide = (slide: Slide): boolean =>
  slide.background?.type === 'image'
  && Boolean(slide.background.image?.imported)
  && !(slide.elements || []).some((e: any) => e.type !== 'shape' || Boolean(stripHtmlTags(String(e.text?.content || '')).trim()))

const elementContentPart = (el: PPTElement): string => {
  if (el.type === 'text') return `${el.id}|t|${el.content || ''}`
  if (el.type === 'shape') return `${el.id}|s|${el.text?.content || ''}`
  if (el.type === 'image') return `${el.id}|i|${el.src || ''}`
  if (el.type === 'table') return `${el.id}|tb|${JSON.stringify(el.data || [])}`
  if (el.type === 'chart') return `${el.id}|ch|${JSON.stringify(el.data || {})}`
  if (el.type === 'latex') return `${el.id}|lx|${el.latex || ''}`
  if (el.type === 'video') return `${el.id}|v|${el.src || ''}`
  if (el.type === 'audio') return `${el.id}|a|${el.src || ''}`
  return `${el.id}|${el.type}`
}

export const slideContentSignature = (slide: Slide): string =>
  `${JSON.stringify(slide.background || null)}::${(slide.elements || []).map(elementContentPart).join('\u001f')}`

export default function useRemixSlideLayout() {
  const mainStore = useMainStore()
  const slidesStore = useSlidesStore()
  const { currentSlide, theme, viewportSize, viewportRatio } = storeToRefs(slidesStore)
  const { addHistorySnapshot } = useHistorySnapshot()

  const remixCurrentSlide = () => {
    const slide = currentSlide.value
    if (!slide) return false

    if (isImportedFlatSlide(slide)) {
      message.info(t('This slide is a flat image and cannot be remixed into a layout.'))
      return false
    }

    const currentSig = slideContentSignature(slide)
    const cached = remixCache.get(slide.id)
    const isContinuingCycle = Boolean(cached && cached.appliedSignature === currentSig)

    if (!isContinuingCycle && hasNonReflowableElements(slide, viewportSize.value, viewportRatio.value)) {
      message.info(t('This slide has charts, tables, or media that cannot be remixed automatically.'))
      return false
    }

    // Snapshot original slide content on first remix, or refresh if the user edited/undid since last remix
    const entry: RemixSnapshot = isContinuingCycle
      ? cached!
      : {
          outline: extractSlideOutline(slide, {
            t,
            viewportHeight: viewportSize.value * viewportRatio.value,
          }),
          cursor: -1,
          appliedSignature: currentSig,
        }

    const layoutIds = getRemixLayoutIds(entry.outline)
    const nextCursor = (entry.cursor + 1) % layoutIds.length
    const nextLayoutId = layoutIds[nextCursor]

    const remixed = reflowSlideToLayout(
      slide,
      nextLayoutId,
      theme.value,
      viewportSize.value,
      viewportRatio.value,
      { t, outline: entry.outline },
    )

    slidesStore.updateSlide({
      elements: remixed.elements,
      background: remixed.background,
      type: remixed.type,
    })
    mainStore.setActiveElementIdList([])

    remixCache.set(slide.id, {
      outline: entry.outline,
      cursor: nextCursor,
      appliedSignature: slideContentSignature(remixed),
    })

    addHistorySnapshot()

    const nameKey = LAYOUT_NAME_KEYS[nextLayoutId] || 'Title & Content'
    message.success(t('Remixed to {p0}', { p0: t(nameKey) }))
    return true
  }

  return {
    remixCurrentSlide,
  }
}
