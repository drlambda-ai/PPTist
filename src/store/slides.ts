import { t } from '@/i18n'
import { defineStore } from 'pinia'
import { omit } from 'lodash'
import { sanitizeElements, sanitizeSlides } from '@/utils/sanitizeSlides'
import type { Slide, SlideTheme, PPTElement, PPTAnimation, SlideTemplate } from '@/types/slides'
import { detachMovedLineConnections, hasLineConnectionChanges, resolveLineConnections } from '@/utils/element'
import { deleteSlidesById, filterValidAnimations, resolveSlideIndex } from '@/utils/slideGuards'

interface RemovePropData {
  id: string
  propName: string | string[]
}

interface UpdateElementData {
  id: string | string[]
  props: Partial<PPTElement>
  slideId?: string
}

interface FormatedAnimation {
  animations: PPTAnimation[]
  autoNext: boolean
}

export interface SlidesState {
  title: string
  theme: SlideTheme
  slides: Slide[]
  slideIndex: number
  viewportSize: number
  viewportRatio: number
  templates: SlideTemplate[]
}

export const useSlidesStore = defineStore('slides', {
  state: (): SlidesState => ({
    title: t('未命名演示文稿'), // 幻灯片标题
    theme: {
      themeColors: ['#5b9bd5', '#ed7d31', '#a5a5a5', '#ffc000', '#4472c4', '#70ad47'],
      fontColor: '#333',
      fontName: '',
      backgroundColor: '#fff',
      shadow: {
        h: 3,
        v: 3,
        blur: 2,
        color: '#808080',
      },
      outline: {
        width: 2,
        color: '#525252',
        style: 'solid',
      },
    }, // 主题样式
    slides: [], // 幻灯片页面数据
    slideIndex: 0, // 当前页面索引
    viewportSize: 1000, // 可视区域宽度基数
    viewportRatio: 0.5625, // 可视区域比例，默认16:9
    templates: [
      { name: t('山河映红'), id: 'template_1', cover: './imgs/template_1.webp', origin: t('官方制作'), dark: false },
      { name: t('都市蓝调'), id: 'template_2', cover: './imgs/template_2.webp', origin: t('官方制作'), dark: false },
      { name: t('智感几何'), id: 'template_3', cover: './imgs/template_3.webp', origin: t('官方制作'), dark: false },
      { name: t('柔光莫兰迪'), id: 'template_4', cover: './imgs/template_4.webp', origin: t('官方制作'), dark: false },
      { name: t('简约绿意'), id: 'template_5', cover: './imgs/template_5.webp', origin: t('社区贡献+官方深度完善优化'), dark: false },
      { name: t('暖色复古'), id: 'template_6', cover: './imgs/template_6.webp', origin: t('社区贡献+官方深度完善优化'), dark: true },
      { name: t('深邃沉稳'), id: 'template_7', cover: './imgs/template_7.webp', origin: t('社区贡献+官方深度完善优化'), dark: true },
      { name: t('浅蓝小清新'), id: 'template_8', cover: './imgs/template_8.webp', origin: t('社区贡献+官方深度完善优化'), dark: false },
    ], // 模板
  }),

  getters: {
    currentSlide(state) {
      return state.slides[state.slideIndex]
    },
  
    currentSlideAnimations(state) {
      const currentSlide = state.slides[state.slideIndex]
      if (!currentSlide?.animations) return []

      return filterValidAnimations(currentSlide.animations, currentSlide.elements)
    },

    // 格式化的当前页动画
    // 将触发条件为“与上一动画同时”的项目向上合并到序列中的同一位置
    // 为触发条件为“上一动画之后”项目的上一项添加自动向下执行标记
    formatedAnimations(state) {
      const currentSlide = state.slides[state.slideIndex]
      if (!currentSlide?.animations) return []

      const animations = filterValidAnimations(currentSlide.animations, currentSlide.elements)

      const formatedAnimations: FormatedAnimation[] = []
      for (const animation of animations) {
        if (animation.trigger === 'click' || !formatedAnimations.length) {
          formatedAnimations.push({ animations: [animation], autoNext: false })
        }
        else if (animation.trigger === 'meantime') {
          const last = formatedAnimations[formatedAnimations.length - 1]
          last.animations = last.animations.filter(item => item.elId !== animation.elId)
          last.animations.push(animation)
          formatedAnimations[formatedAnimations.length - 1] = last
        }
        else if (animation.trigger === 'auto') {
          const last = formatedAnimations[formatedAnimations.length - 1]
          last.autoNext = true
          formatedAnimations[formatedAnimations.length - 1] = last
          formatedAnimations.push({ animations: [animation], autoNext: false })
        }
      }
      return formatedAnimations
    },
  },

  actions: {
    setTitle(title: string) {
      if (!title) this.title = t('未命名演示文稿')
      else this.title = title
    },

    setTheme(themeProps: Partial<SlideTheme>) {
      this.theme = { ...this.theme, ...themeProps }
    },
  
    setViewportSize(size: number) {
      this.viewportSize = size
    },
  
    setViewportRatio(viewportRatio: number) {
      this.viewportRatio = viewportRatio
    },
  
    setSlides(slides: Slide[], themeProps?: Partial<SlideTheme>) {
      this.slides = sanitizeSlides(slides).map(slide => ({ ...slide, elements: resolveLineConnections(slide.elements) }))
      if (themeProps) this.setTheme(themeProps)
    },
  
    setTemplates(templates: SlideTemplate[]) {
      this.templates = templates
    },
  
    addSlide(slide: Slide | Slide[]) {
      const slides = sanitizeSlides(Array.isArray(slide) ? slide : [slide])
      if (!slides.length) return
      for (const slide of slides) {
        if (slide.sectionTag) delete slide.sectionTag
        slide.elements = resolveLineConnections(slide.elements)
      }

      const addIndex = Math.max(0, Math.min(this.slideIndex + 1, this.slides.length))
      this.slides.splice(addIndex, 0, ...slides)
      this.slideIndex = addIndex
    },
  
    updateSlide(props: Partial<Slide>, slideId?: string) {
      const slideIndex = resolveSlideIndex(this.slides, slideId, this.slideIndex)
      if (slideIndex === -1) return
      const newProps = props.elements ? { ...props, elements: resolveLineConnections(props.elements) } : props
      this.slides[slideIndex] = { ...this.slides[slideIndex], ...newProps }
    },
  
    removeSlideProps(data: RemovePropData) {
      const { id, propName } = data

      const slides = this.slides.map(slide => {
        return slide.id === id ? omit(slide, propName) : slide
      }) as Slide[]
      this.slides = slides
    },
  
    deleteSlide(slideId: string | string[]) {
      const result = deleteSlidesById(this.slides, slideId, this.slideIndex)
      if (!result.deletedCount) return

      this.slideIndex = result.slideIndex
      this.slides = result.slides
    },
  
    updateSlideIndex(index: number) {
      this.slideIndex = index
    },
  
    addElement(element: PPTElement | PPTElement[]) {
      const slideIndex = resolveSlideIndex(this.slides, undefined, this.slideIndex)
      if (slideIndex === -1) return
      const elements = Array.isArray(element) ? element : [element]
      if (!elements.length) return
      sanitizeElements(elements)
      const currentSlideEls = this.slides[slideIndex].elements
      const newEls = [...currentSlideEls, ...elements]
      this.slides[slideIndex].elements = resolveLineConnections(newEls)
    },

    deleteElement(elementId: string | string[]) {
      const slideIndex = resolveSlideIndex(this.slides, undefined, this.slideIndex)
      if (slideIndex === -1) return
      const elementIdList = Array.isArray(elementId) ? elementId : [elementId]
      const currentSlideEls = this.slides[slideIndex].elements
      const newEls = currentSlideEls.filter(item => !elementIdList.includes(item.id))
      this.slides[slideIndex].elements = resolveLineConnections(newEls)
    },
  
    updateElement(data: UpdateElementData) {
      const { id, props, slideId } = data
      const elIdList = typeof id === 'string' ? [id] : id

      const slideIndex = resolveSlideIndex(this.slides, slideId, this.slideIndex)
      if (slideIndex === -1) return
      const slide = this.slides[slideIndex]
      const propNames = Object.keys(props)
      let connectionsChanged = false
      const elements = slide.elements.map(el => {
        if (!elIdList.includes(el.id)) return el
        if (hasLineConnectionChanges(el, propNames)) connectionsChanged = true
        return { ...el, ...props }
      })
      // 面板主动改变线条位置时解除外部绑定；随动产生的坐标由整批提交入口处理。
      const nextElements = 'left' in props || 'top' in props
        ? detachMovedLineConnections(elements as PPTElement[], slide.elements) : elements as PPTElement[]
      this.slides[slideIndex].elements = connectionsChanged ? resolveLineConnections(nextElements) : nextElements
    },
  
    removeElementProps(data: RemovePropData) {
      const { id, propName } = data
      const propsNames = typeof propName === 'string' ? [propName] : propName
  
      const slideIndex = resolveSlideIndex(this.slides, undefined, this.slideIndex)
      if (slideIndex === -1) return
      const slide = this.slides[slideIndex]
      let connectionsChanged = false
      const elements = slide.elements.map(el => {
        if (el.id !== id) return el
        if (hasLineConnectionChanges(el, propsNames)) connectionsChanged = true
        return omit(el, propsNames)
      })
      this.slides[slideIndex].elements = connectionsChanged ? resolveLineConnections(elements as PPTElement[]) : elements as PPTElement[]
    },
  },
})
