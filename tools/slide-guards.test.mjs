/* eslint-env node */
import { test } from 'node:test'
import { Buffer } from 'node:buffer'
import assert from 'node:assert/strict'
import process from 'node:process'
import { build } from 'esbuild'

const mockPlugin = {
  name: 'mock-i18n-dompurify-devtools',
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^@\/i18n$/ }, () => ({
      path: 'mock-i18n',
      namespace: 'mock',
    }))
    pluginBuild.onResolve({ filter: /^dompurify$/ }, () => ({
      path: 'mock-dompurify',
      namespace: 'mock',
    }))
    pluginBuild.onResolve({ filter: /^@vue\/devtools-/ }, () => ({
      path: 'mock-devtools',
      namespace: 'mock',
    }))
    pluginBuild.onLoad({ filter: /^mock-i18n$/, namespace: 'mock' }, () => ({
      contents: 'export const t = (k) => k\nexport const direction = "ltr"\nexport const lang = "en"',
      loader: 'js',
    }))
    pluginBuild.onLoad({ filter: /^mock-dompurify$/, namespace: 'mock' }, () => ({
      contents: 'export default { sanitize: (html) => html }',
      loader: 'js',
    }))
    pluginBuild.onLoad({ filter: /^mock-devtools$/, namespace: 'mock' }, () => ({
      contents: 'export const setupDevtoolsPlugin = () => {}',
      loader: 'js',
    }))
  },
}

const importBundled = async (entryPoint, plugins = [mockPlugin]) => {
  const built = await build({
    entryPoints: [entryPoint],
    tsconfig: 'tsconfig.app.json',
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    plugins,
  })
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`)
}

const importInlineBundled = async (contents, plugins = [mockPlugin]) => {
  const built = await build({
    stdin: {
      contents,
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    tsconfig: 'tsconfig.app.json',
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    plugins,
  })
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`)
}

const {
  deleteSlidesById,
  filterValidAnimations,
  moveBottomElement,
  moveDownElement,
  moveTopElement,
  moveUpElement,
  pickUpperTextElements,
  prepareElementsForSlide,
  reorderAnimationList,
  reorderSlideElement,
  resolveClipShapeEntry,
  resolveSlideIndex,
  resolveToolbarMode,
} = await importBundled('src/utils/slideGuards.ts')

const { createPinia, setActivePinia, useSlidesStore } = await importInlineBundled(
  'export { createPinia, setActivePinia } from "pinia"\nexport { useSlidesStore } from "./src/store/slides"',
  [mockPlugin],
)
const { CLIPPATHS } = await importBundled('src/configs/imageClip.ts', [mockPlugin])
const useClipImageModule = await importBundled('src/views/components/element/ImageElement/useClipImage.ts', [mockPlugin])
const useClipImage = useClipImageModule.default

const makeTextEl = (id, overrides = {}) => ({
  type: 'text',
  id,
  left: 10,
  top: 20,
  width: 200,
  height: 40,
  content: `<p>${id}</p>`,
  rotate: 0,
  defaultFontName: '',
  defaultColor: '#333',
  ...overrides,
})

const makeShapeEl = (id, overrides = {}) => ({
  type: 'shape',
  id,
  left: 10,
  top: 20,
  width: 100,
  height: 100,
  viewBox: [100, 100],
  path: 'M 0 0 L 100 0 L 100 100 L 0 100 Z',
  fill: '#5b9bd5',
  fixedRatio: false,
  rotate: 0,
  ...overrides,
})

const makeSlide = (id, elements = [], extra = {}) => ({
  id,
  elements,
  ...extra,
})

test('resolveSlideIndex and store updateSlide(-1) / deleteSlide(-1) never mutate index -1 or corrupt array', () => {
  const slides = [makeSlide('s1', [makeTextEl('t1')]), makeSlide('s2', [makeTextEl('t2')], { sectionTag: 'Sec 2' })]
  assert.equal(resolveSlideIndex(slides, 'missing', 0), -1)
  assert.equal(resolveSlideIndex(slides, undefined, -1), -1)
  assert.equal(resolveSlideIndex(slides, undefined, 99), -1)
  assert.equal(resolveSlideIndex(slides, 's2', 0), 1)

  const noDelete = deleteSlidesById(slides, 'missing', 1)
  assert.equal(noDelete.deletedCount, 0)
  assert.equal(noDelete.slideIndex, 1)
  assert.equal(noDelete.slides.length, 2)

  setActivePinia(createPinia())
  const store = useSlidesStore()
  store.setSlides([makeSlide('s1', [makeTextEl('t1')]), makeSlide('s2', [makeTextEl('t2')])])
  store.updateSlideIndex(1)

  // Missing slideId (resolves to -1 internally) must not write slides[-1]
  store.updateSlide({ remark: 'bad' }, 'non-existent-id')
  assert.equal(Object.prototype.hasOwnProperty.call(store.slides, '-1'), false)
  assert.equal(store.slides.length, 2)

  // Out-of-bounds slideIndex (-1) must also be a no-op
  store.updateSlideIndex(-1)
  store.updateSlide({ remark: 'still-bad' })
  store.updateElement({ id: 't1', props: { left: 99 } })
  assert.equal(Object.prototype.hasOwnProperty.call(store.slides, '-1'), false)

  // deleteSlide with missing id must not read slides[-1].sectionTag or splice the last slide
  store.updateSlideIndex(1)
  store.deleteSlide('non-existent-id')
  assert.equal(store.slides.length, 2)
  assert.equal(store.slideIndex, 1)
  assert.deepEqual(store.slides.map(s => s.id), ['s1', 's2'])
})

test('pickUpperTextElements skips missing element pairs and non-text upper elements', () => {
  const upperText = makeTextEl('t1', { top: 20 })
  const lowerText = makeTextEl('t2', { top: 100 })
  const upperShape = makeShapeEl('sh1', { top: 10 })

  const uppers = pickUpperTextElements(
    [upperText, lowerText, upperShape],
    ['t1|t2', 't1|missing', 'missing1|missing2', 'sh1|lowerText', 'sh1|t2'],
  )
  assert.deepEqual(uppers.map(el => el.id), ['t1'])
})

test('useClipImage and resolveClipShapeEntry fall back to rect for unknown or prototype shapes', () => {
  const fallback = resolveClipShapeEntry(CLIPPATHS, 'nonexistent-shape', 12)
  assert.equal(fallback.type, CLIPPATHS.rect.type)
  assert.equal(fallback.radius, '12px')
  assert.equal(fallback.style, 'inset(0 round 12px)')

  const protoFallback = resolveClipShapeEntry(CLIPPATHS, 'toString')
  assert.equal(protoFallback.type, CLIPPATHS.rect.type)

  const elRef = {
    value: {
      type: 'image',
      id: 'img1',
      left: 0,
      top: 0,
      width: 200,
      height: 150,
      rotate: 0,
      src: 'https://example.com/a.png',
      fixedRatio: true,
      clip: {
        shape: 'unknown_shape_from_import',
        range: [[0, 0], [100, 100]],
      },
    },
  }
  const { clipShape, imgPosition } = useClipImage(elRef)
  assert.equal(clipShape.value.type, 'rect')
  assert.equal(imgPosition.value.width, '100%')
})

test('prepareElementsForSlide guards empty element lists and missing currentSlide', () => {
  const slide = makeSlide('s1', [makeTextEl('t1', { left: 10, top: 20, width: 200, height: 40 })])

  assert.equal(prepareElementsForSlide([], slide), null)
  assert.equal(prepareElementsForSlide([undefined], slide), null)
  assert.equal(prepareElementsForSlide([makeTextEl('paste1')], undefined), null)

  const prepared = prepareElementsForSlide([makeTextEl('t1', { left: 10, top: 20, width: 200, height: 40 })], slide)
  assert.ok(prepared)
  assert.equal(prepared.elements[0].left, 20)
  assert.equal(prepared.elements[0].top, 30)
  assert.notEqual(prepared.elements[0].id, 't1')
})

test('resolveToolbarMode falls back to slide mode when handleElement is missing', () => {
  const el1 = makeTextEl('t1')
  const el2 = makeTextEl('t2')

  // Single stale id with missing handleElement must NOT keep element toolbar active
  assert.equal(resolveToolbarMode({
    activeElementIdList: ['deleted-id'],
    activeElementList: [],
    activeGroupElementId: '',
    handleElement: null,
  }), 'slide')

  // Valid single selection
  assert.equal(resolveToolbarMode({
    activeElementIdList: ['t1'],
    activeElementList: [el1],
    activeGroupElementId: '',
    handleElement: el1,
  }), 'element')

  // Multi-select with stale ids that no longer exist on slide
  assert.equal(resolveToolbarMode({
    activeElementIdList: ['d1', 'd2'],
    activeElementList: [],
    activeGroupElementId: '',
    handleElement: null,
  }), 'slide')

  // Multi-select with missing activeGroupElement falls back to multi
  assert.equal(resolveToolbarMode({
    activeElementIdList: ['t1', 't2'],
    activeElementList: [el1, el2],
    activeGroupElementId: 'missing-group-el',
    handleElement: null,
  }), 'multi')

  // Multi-select with valid activeGroupElement and handleElement uses element toolbar
  assert.equal(resolveToolbarMode({
    activeElementIdList: ['t1', 't2'],
    activeElementList: [el1, el2],
    activeGroupElementId: 't2',
    handleElement: el2,
  }), 'element')
})

test('element ordering and animation guards handle missing elements and out-of-bounds indices safely', () => {
  const el1 = makeTextEl('t1')
  const el2 = makeTextEl('t2')
  const missing = makeTextEl('missing')
  const missingGroup = makeTextEl('missing-grp', { groupId: 'g-missing' })

  assert.equal(moveUpElement([el1, el2], missing), undefined)
  assert.equal(moveDownElement([el1, el2], missing), undefined)
  assert.equal(moveTopElement([el1, el2], missing), null)
  assert.equal(moveBottomElement([el1, el2], missing), undefined)
  assert.equal(moveUpElement([el1, el2], missingGroup), undefined)
  assert.equal(reorderSlideElement([el1, el2], undefined, 'up'), null)

  const anims = [
    { id: 'a1', elId: 't1', type: 'in', effect: 'fadeIn', duration: 500, trigger: 'click' },
    { id: 'a2', elId: 't2', type: 'in', effect: 'fadeIn', duration: 500, trigger: 'auto' },
  ]
  assert.equal(reorderAnimationList(anims, 5, 0), null)
  assert.equal(reorderAnimationList(anims, 0, -1), null)
  const reordered = reorderAnimationList(anims, 0, 1)
  assert.deepEqual(reordered.map(a => a.id), ['a2', 'a1'])

  const validAnims = filterValidAnimations([undefined, anims[0], { ...anims[1], elId: 'deleted' }], [el1])
  assert.deepEqual(validAnims.map(a => a.id), ['a1'])
})
