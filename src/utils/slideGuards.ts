import type { PPTAnimation, PPTElement, PPTTextElement, Slide } from '@/types/slides'
import { ElementOrderCommands } from '@/types/edit'
import { createElementIdMap, getElementRange, remapLineConnections } from '@/utils/element'

export type ToolbarMode = 'slide' | 'element' | 'multi'

export interface ToolbarModeContext {
  activeElementIdList: readonly string[]
  activeElementList: readonly PPTElement[]
  activeGroupElementId: string
  handleElement: PPTElement | null | undefined
}

/**
 * Resolve a valid slide index by explicit slideId or fallback index, returning -1 when out of range.
 */
export const resolveSlideIndex = (
  slides: readonly Slide[],
  slideId?: string,
  fallbackIndex = -1,
): number => {
  const index = slideId ? slides.findIndex(item => item.id === slideId) : fallbackIndex
  return index >= 0 && index < slides.length ? index : -1
}

/**
 * Remove slides matching slideId while preserving sectionTag transfer and skipping missing ids.
 */
export const deleteSlidesById = (
  slides: readonly Slide[],
  slideId: string | string[],
  currentSlideIndex: number,
): { slides: Slide[]; slideIndex: number; deletedCount: number } => {
  const slidesId = Array.isArray(slideId) ? slideId : [slideId]
  const nextSlides: Slide[] = JSON.parse(JSON.stringify(slides))
  const deletedIndices: number[] = []

  for (const deletedId of slidesId) {
    const index = nextSlides.findIndex(item => item.id === deletedId)
    if (index === -1) continue
    deletedIndices.push(index)

    const deletedSlideSection = nextSlides[index].sectionTag
    if (deletedSlideSection) {
      const handleSlideNext = nextSlides[index + 1]
      if (handleSlideNext && !handleSlideNext.sectionTag) {
        delete nextSlides[index].sectionTag
        nextSlides[index + 1].sectionTag = deletedSlideSection
      }
    }

    nextSlides.splice(index, 1)
  }

  if (!deletedIndices.length) {
    return {
      slides: nextSlides,
      slideIndex: currentSlideIndex,
      deletedCount: 0,
    }
  }

  let newIndex = Math.min(...deletedIndices)
  const maxIndex = nextSlides.length - 1
  if (newIndex > maxIndex) newIndex = maxIndex

  return {
    slides: nextSlides,
    slideIndex: newIndex,
    deletedCount: deletedIndices.length,
  }
}

/**
 * Filter out null/undefined animations and animations pointing to missing slide elements.
 */
export const filterValidAnimations = (
  animations: readonly PPTAnimation[] | undefined,
  elements: readonly PPTElement[] | undefined,
): PPTAnimation[] => {
  if (!animations?.length || !elements?.length) return []
  const elIds = new Set(elements.filter(Boolean).map(el => el.id))
  return animations.filter((animation): animation is PPTAnimation => Boolean(animation) && elIds.has(animation.elId))
}

/**
 * Reorder an animation list cleanly, returning null when indices are invalid or unchanged.
 */
export const reorderAnimationList = (
  animations: readonly PPTAnimation[],
  oldIndex: number | undefined,
  newIndex: number | undefined,
): PPTAnimation[] | null => {
  if (newIndex === undefined || oldIndex === undefined || newIndex === oldIndex) return null
  if (oldIndex < 0 || oldIndex >= animations.length || newIndex < 0 || newIndex >= animations.length) return null

  const next: PPTAnimation[] = JSON.parse(JSON.stringify(animations))
  const animation = next[oldIndex]
  if (!animation) return null

  next.splice(oldIndex, 1)
  next.splice(newIndex, 0, animation)
  return next
}

/**
 * Decide which toolbar tab set should be active; falls back to slide tabs if handleElement is missing.
 */
export const resolveToolbarMode = ({
  activeElementIdList,
  activeElementList,
  activeGroupElementId,
  handleElement,
}: ToolbarModeContext): ToolbarMode => {
  if (!activeElementIdList.length) return 'slide'
  if (activeElementIdList.length > 1) {
    if (!activeElementList.length) return 'slide'
    if (!activeGroupElementId) return 'multi'

    const activeGroupElement = activeElementList.find(item => item?.id === activeGroupElementId)
    if (activeGroupElement && handleElement) return 'element'
    return 'multi'
  }
  return handleElement ? 'element' : 'slide'
}

/**
 * Pick the upper text element from each colliding id pair, ignoring pairs with missing elements.
 */
export const pickUpperTextElements = (
  elements: readonly PPTElement[],
  pairKeys: Iterable<string>,
): PPTTextElement[] => {
  const byId = new Map<string, PPTElement>()
  for (const el of elements) {
    if (el) byId.set(el.id, el)
  }

  const uppers: PPTTextElement[] = []
  for (const key of pairKeys) {
    const pair = key
      .split('|')
      .map(id => byId.get(id))
      .filter((el): el is PPTElement => Boolean(el))
    if (pair.length < 2) continue

    pair.sort((a, b) => a.top - b.top)
    const upper = pair[0]
    if (upper && upper.type === 'text') uppers.push(upper)
  }
  return uppers
}

/**
 * Look up an image clip path entry by shape name, falling back to `rect` for unknown shapes.
 */
export const resolveClipShapeEntry = <T extends { radius?: string; style: string }>(
  clipPaths: Record<string, T>,
  shape?: string,
  radius?: number,
): T => {
  const hasOwnShape = Boolean(shape && Object.prototype.hasOwnProperty.call(clipPaths, shape))
  let entry = (hasOwnShape && shape ? clipPaths[shape] : undefined) || clipPaths.rect

  if (entry && entry.radius !== undefined && radius) {
    entry = {
      ...entry,
      radius: `${radius}px`,
      style: `inset(0 round ${radius}px)`,
    }
  }
  return entry
}

/**
 * Prepare pasted/inserted elements for the active slide, returning null when input or slide is missing.
 */
export const prepareElementsForSlide = (
  elements: PPTElement[],
  currentSlide: Slide | null | undefined,
): { elements: PPTElement[]; elIds: string[] } | null => {
  const firstElement = elements[0]
  if (!elements.length || !firstElement || !currentSlide) return null

  const { groupIdMap, elIdMap } = createElementIdMap(elements)
  const slideElements = currentSlide.elements || []

  let offset = 0
  let lastSameElement: PPTElement | undefined

  do {
    lastSameElement = slideElements.find(el => {
      if (!el || el.type !== firstElement.type) return false

      const { minX: oMinX, maxX: oMaxX, minY: oMinY, maxY: oMaxY } = getElementRange(el)
      const { minX: nMinX, maxX: nMaxX, minY: nMinY, maxY: nMaxY } = getElementRange({
        ...firstElement,
        left: firstElement.left + offset,
        top: firstElement.top + offset,
      })
      return oMinX === nMinX && oMaxX === nMaxX && oMinY === nMinY && oMaxY === nMaxY
    })
    if (lastSameElement) offset += 10
  } while (lastSameElement)

  for (const element of elements) {
    remapLineConnections(element, elIdMap)
    element.id = elIdMap[element.id]
    element.left = element.left + offset
    element.top = element.top + offset
    if (element.groupId) element.groupId = groupIdMap[element.groupId]
  }

  return {
    elements,
    elIds: Object.values(elIdMap),
  }
}

const getCombineElementLevelRange = (elementList: readonly PPTElement[], combineElementList: readonly PPTElement[]) => {
  if (!combineElementList.length) return { minLevel: -1, maxLevel: -1 }
  return {
    minLevel: elementList.findIndex(item => item.id === combineElementList[0].id),
    maxLevel: elementList.findIndex(item => item.id === combineElementList[combineElementList.length - 1].id),
  }
}

export const moveUpElement = (elementList: readonly PPTElement[], element: PPTElement): PPTElement[] | undefined => {
  const copyOfElementList: PPTElement[] = JSON.parse(JSON.stringify(elementList))

  if (element.groupId) {
    const combineElementList = copyOfElementList.filter(item => item.groupId === element.groupId)
    const { minLevel, maxLevel } = getCombineElementLevelRange(elementList, combineElementList)
    if (minLevel < 0 || maxLevel < 0 || maxLevel >= elementList.length - 1) return

    const nextElement = copyOfElementList[maxLevel + 1]
    if (!nextElement) return
    const movedElementList = copyOfElementList.splice(minLevel, combineElementList.length)

    if (nextElement.groupId) {
      const nextCombineElementList = copyOfElementList.filter(item => item.groupId === nextElement.groupId)
      copyOfElementList.splice(minLevel + nextCombineElementList.length, 0, ...movedElementList)
    }
    else copyOfElementList.splice(minLevel + 1, 0, ...movedElementList)
  }
  else {
    const level = elementList.findIndex(item => item.id === element.id)
    if (level < 0 || level >= elementList.length - 1) return

    const nextElement = copyOfElementList[level + 1]
    if (!nextElement) return
    const movedElement = copyOfElementList.splice(level, 1)[0]

    if (nextElement.groupId) {
      const combineElementList = copyOfElementList.filter(item => item.groupId === nextElement.groupId)
      copyOfElementList.splice(level + combineElementList.length, 0, movedElement)
    }
    else copyOfElementList.splice(level + 1, 0, movedElement)
  }

  return copyOfElementList
}

export const moveDownElement = (elementList: readonly PPTElement[], element: PPTElement): PPTElement[] | undefined => {
  const copyOfElementList: PPTElement[] = JSON.parse(JSON.stringify(elementList))

  if (element.groupId) {
    const combineElementList = copyOfElementList.filter(item => item.groupId === element.groupId)
    const { minLevel } = getCombineElementLevelRange(elementList, combineElementList)
    if (minLevel <= 0) return

    const prevElement = copyOfElementList[minLevel - 1]
    if (!prevElement) return
    const movedElementList = copyOfElementList.splice(minLevel, combineElementList.length)

    if (prevElement.groupId) {
      const prevCombineElementList = copyOfElementList.filter(item => item.groupId === prevElement.groupId)
      copyOfElementList.splice(minLevel - prevCombineElementList.length, 0, ...movedElementList)
    }
    else copyOfElementList.splice(minLevel - 1, 0, ...movedElementList)
  }
  else {
    const level = elementList.findIndex(item => item.id === element.id)
    if (level <= 0) return

    const prevElement = copyOfElementList[level - 1]
    if (!prevElement) return
    const movedElement = copyOfElementList.splice(level, 1)[0]

    if (prevElement.groupId) {
      const combineElementList = copyOfElementList.filter(item => item.groupId === prevElement.groupId)
      copyOfElementList.splice(level - combineElementList.length, 0, movedElement)
    }
    else copyOfElementList.splice(level - 1, 0, movedElement)
  }

  return copyOfElementList
}

export const moveTopElement = (elementList: readonly PPTElement[], element: PPTElement): PPTElement[] | null => {
  const copyOfElementList: PPTElement[] = JSON.parse(JSON.stringify(elementList))

  if (element.groupId) {
    const combineElementList = copyOfElementList.filter(item => item.groupId === element.groupId)
    const { minLevel, maxLevel } = getCombineElementLevelRange(elementList, combineElementList)
    if (minLevel < 0 || maxLevel < 0 || maxLevel >= elementList.length - 1) return null

    const movedElementList = copyOfElementList.splice(minLevel, combineElementList.length)
    copyOfElementList.push(...movedElementList)
  }
  else {
    const level = elementList.findIndex(item => item.id === element.id)
    if (level < 0 || level >= elementList.length - 1) return null

    const [movedElement] = copyOfElementList.splice(level, 1)
    if (!movedElement) return null
    copyOfElementList.push(movedElement)
  }

  return copyOfElementList
}

export const moveBottomElement = (elementList: readonly PPTElement[], element: PPTElement): PPTElement[] | undefined => {
  const copyOfElementList: PPTElement[] = JSON.parse(JSON.stringify(elementList))

  if (element.groupId) {
    const combineElementList = copyOfElementList.filter(item => item.groupId === element.groupId)
    const { minLevel } = getCombineElementLevelRange(elementList, combineElementList)
    if (minLevel <= 0) return

    const movedElementList = copyOfElementList.splice(minLevel, combineElementList.length)
    copyOfElementList.unshift(...movedElementList)
  }
  else {
    const level = elementList.findIndex(item => item.id === element.id)
    if (level <= 0) return

    const [movedElement] = copyOfElementList.splice(level, 1)
    if (!movedElement) return
    copyOfElementList.unshift(movedElement)
  }

  return copyOfElementList
}

export const reorderSlideElement = (
  elementList: readonly PPTElement[],
  element: PPTElement | null | undefined,
  command: ElementOrderCommands,
): PPTElement[] | null | undefined => {
  if (!element || !elementList.length) return null

  switch (command) {
    case ElementOrderCommands.UP:
      return moveUpElement(elementList, element)
    case ElementOrderCommands.DOWN:
      return moveDownElement(elementList, element)
    case ElementOrderCommands.TOP:
      return moveTopElement(elementList, element)
    case ElementOrderCommands.BOTTOM:
      return moveBottomElement(elementList, element)
    default:
      return null
  }
}
