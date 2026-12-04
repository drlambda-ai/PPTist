<template>
  <div class="templates-popover">
    <div class="mode-tabs">
      <div
        class="mode-tab"
        :class="{ active: activeMode === 'layouts' }"
        @click="activeMode = 'layouts'"
      >{{ t('Layouts') }}</div>
      <div
        class="mode-tab"
        :class="{ active: activeMode === 'templates' }"
        @click="switchToTemplates()"
      >{{ t('Templates') }}</div>
    </div>

    <div class="layouts-view" v-if="activeMode === 'layouts'">
      <div class="layouts-grid">
        <div
          class="layout-item"
          v-for="item in themeLayouts"
          :key="item.id"
          @click="insertTemplate(item.slide)"
        >
          <div class="layout-thumb-wrap">
            <ThumbnailSlide class="thumbnail" :slide="item.slide" :size="226" />
            <div class="btns">
              <Button class="btn" type="primary" size="small">{{ t('Insert layout') }}</Button>
            </div>
          </div>
          <div class="layout-name">{{ t(item.nameKey) }}</div>
        </div>
      </div>
    </div>

    <div class="templates" v-else>
      <div class="templates-toolbar">
        <input
          class="catalog-search"
          type="text"
          v-model="searchQuery"
          :placeholder="t('Search templates')"
        />
        <div class="theme-filter-pills">
          <div
            class="theme-pill"
            :class="{ active: activeThemeFilter === item.value }"
            v-for="item in themeFilters"
            :key="item.value"
            @click="setThemeFilter(item.value)"
          >{{ item.label }}</div>
        </div>
      </div>
      <div class="templates-body">
        <div class="catalogs-wrap">
          <div class="catalogs">
            <div
              class="catalog"
              :class="{ 'active': activeCatalog === item.id }"
              v-for="item in filteredTemplates"
              :key="item.id"
              @click="changeCatalog(item.id)"
            >{{ item.name }}</div>
            <div class="empty-catalog" v-if="!filteredTemplates.length">{{ t('No matching templates') }}</div>
          </div>
        </div>
        <div class="content" v-loading="{ state: loading, text: t('加载中...') }">
          <div class="header">
            <div class="types">
              <div
                class="type"
                :class="{ 'active': activeType === item.value }"
                v-for="item in types"
                :key="item.value"
                @click="activeType = item.value"
              >{{ item.label }}</div>
            </div>
            <div class="insert-all" v-if="slides.length" @click="insertTemplates({ slides, theme: templateTheme })">{{ t('插入全部') }}</div>
          </div>
          <div class="list" ref="listRef">
            <template v-for="slide in slides" :key="slide.id">
              <div
                class="slide-item"
                v-if="slide.type === activeType || activeType === 'all'"
              >
                <ThumbnailSlide class="thumbnail" :slide="slide" :size="172" />

                <div class="btns">
                  <Button class="btn" type="primary" size="small" @click="insertTemplate(slide)">{{ t('插入模板') }}</Button>
                </div>
              </div>
            </template>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { t } from '@/i18n'

import { computed, ref, useTemplateRef, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import type { Slide, SlideTheme } from '@/types/slides'
import { buildThemeLayouts } from '@/configs/layouts'
import api from '@/services'

import ThumbnailSlide from '@/views/components/ThumbnailSlide/index.vue'
import Button from '@/components/Button.vue'

const emit = defineEmits<{
  (event: 'select', payload: Slide): void
  (event: 'selectAll', payload: { slides: Slide[], theme: Partial<SlideTheme> }): void
}>()

const slidesStore = useSlidesStore()
const { templates, theme: deckTheme, currentSlide, viewportSize, viewportRatio } = storeToRefs(slidesStore)

const activeMode = ref<'layouts' | 'templates'>('layouts')
const searchQuery = ref('')
const activeThemeFilter = ref<'all' | 'light' | 'dark'>('all')
const themeFilters: Array<{ label: string; value: 'all' | 'light' | 'dark' }> = [
  { label: t('全部'), value: 'all' },
  { label: t('Light'), value: 'light' },
  { label: t('Dark'), value: 'dark' },
]

const themeLayouts = computed(() =>
  buildThemeLayouts(deckTheme.value, currentSlide.value?.background, {
    t,
    viewportSize: viewportSize.value,
    viewportRatio: viewportRatio.value,
  }),
)

const filteredTemplates = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return templates.value.filter(item => {
    if (activeThemeFilter.value === 'light' && item.dark) return false
    if (activeThemeFilter.value === 'dark' && !item.dark) return false
    if (!q) return true
    const haystack = [item.name, item.palette, item.mood, item.motif].filter(Boolean).join(' ').toLowerCase()
    return haystack.includes(q)
  })
})

const setThemeFilter = (mode: 'all' | 'light' | 'dark') => {
  activeThemeFilter.value = mode
}

const slides = ref<Slide[]>([])
const templateTheme = ref<Partial<SlideTheme>>({})
const listRef = useTemplateRef<HTMLElement>('listRef')
const types = ref<{
  label: string
  value: string
}[]>([
  { label: t('全部'), value: 'all' },
  { label: t('封面'), value: 'cover' },
  { label: t('目录'), value: 'contents' },
  { label: t('过渡'), value: 'transition' },
  { label: t('内容'), value: 'content' },
  { label: t('结束'), value: 'end' },
])
const activeType = ref('all')

const activeCatalog = ref('')
const loading = ref(false)
let catalogRequestSeq = 0

const insertTemplate = (slide: Slide) => {
  emit('select', slide)
}

const insertTemplates = ({ slides, theme }: { slides: Slide[], theme: Partial<SlideTheme> }) => {
  if (!slides.length) return
  emit('selectAll', { slides, theme })
}

const changeCatalog = (id: string) => {
  const reqSeq = ++catalogRequestSeq
  loading.value = true
  activeCatalog.value = id
  api.getMockData(id).then(ret => {
    if (reqSeq !== catalogRequestSeq) return
    slides.value = ret.slides
    if (ret.theme) templateTheme.value = ret.theme

    loading.value = false

    if (listRef.value) listRef.value.scrollTo(0, 0)
  }).catch(() => {
    if (reqSeq !== catalogRequestSeq) return
    loading.value = false
  })
}

watch(filteredTemplates, list => {
  if (activeMode.value !== 'templates') return
  if (!list.length) {
    catalogRequestSeq += 1
    loading.value = false
    activeCatalog.value = ''
    slides.value = []
    templateTheme.value = {}
    return
  }
  if (!list.some(item => item.id === activeCatalog.value)) {
    changeCatalog(list[0].id)
  }
})

const switchToTemplates = () => {
  activeMode.value = 'templates'
  const list = filteredTemplates.value
  if (!list.length) {
    catalogRequestSeq += 1
    loading.value = false
    activeCatalog.value = ''
    slides.value = []
    templateTheme.value = {}
    return
  }
  if (!activeCatalog.value || !list.some(item => item.id === activeCatalog.value)) {
    changeCatalog(list[0].id)
  }
}
</script>

<style lang="scss" scoped>
.templates-popover {
  width: 500px;
  height: 516px;
  display: flex;
  flex-direction: column;
  user-select: none;
}
.mode-tabs {
  display: flex;
  gap: 6px;
  padding-bottom: 10px;
  margin-bottom: 10px;
  border-bottom: 1px solid $borderColor;
  flex-shrink: 0;

  .mode-tab {
    padding: 5px 14px;
    border-radius: $borderRadius;
    font-size: 13px;
    color: #666;
    cursor: pointer;
    transition: all $transitionDelay;

    &:hover {
      background-color: #f5f5f5;
      color: $textColor;
    }

    &.active {
      color: $themeColor;
      background-color: rgba($color: $themeColor, $alpha: .08);
      font-weight: 700;
    }
  }
}
.layouts-view {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding-right: 4px;
}
.layouts-grid {
  @include flex-grid-layout();
}
.layout-item {
  @include flex-grid-layout-children(2, 48.5%);
  cursor: pointer;

  &:hover .btns {
    opacity: 1;
  }

  &:hover .thumbnail {
    outline-color: $themeColor;
  }

  .layout-thumb-wrap {
    position: relative;
    width: fit-content;
    margin: 0 auto;
  }

  .btns {
    @include absolute-0();

    flex-direction: column;
    justify-content: center;
    align-items: center;
    display: flex;
    background-color: rgba($color: #000, $alpha: .22);
    opacity: 0;
    transition: opacity $transitionDelay;
    border-radius: $borderRadius;
  }

  .thumbnail {
    outline: 2px solid $borderColor;
    transition: outline $transitionDelay;
    border-radius: $borderRadius;
  }

  .layout-name {
    margin-top: 5px;
    font-size: 12px;
    color: $textColor;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
.templates {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.templates-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  flex-shrink: 0;
}
.theme-filter-pills {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 2px;
  border: 1px solid $borderColor;
  border-radius: $borderRadius;
  background-color: #f8f9fa;
  flex-shrink: 0;

  .theme-pill {
    padding: 3px 9px;
    border-radius: 3px;
    font-size: 12px;
    color: #666;
    cursor: pointer;
    transition: all $transitionDelay;
    white-space: nowrap;

    &:hover {
      color: $textColor;
    }

    &.active {
      color: $themeColor;
      background-color: #fff;
      font-weight: 700;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
    }
  }
}
.templates-body {
  flex: 1;
  min-height: 0;
  display: flex;
}
.catalogs-wrap {
  width: 126px;
  margin-right: 10px;
  padding-right: 10px;
  border-right: 1px solid $borderColor;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}
.catalog-search {
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  font-size: 12px;
  border: 1px solid $borderColor;
  border-radius: $borderRadius;
  outline: none;
  background-color: #fff;
  color: $textColor;
  box-sizing: border-box;

  &:focus {
    border-color: $themeColor;
  }
}
.catalogs {
  flex: 1;
  min-height: 0;
  overflow: auto;

  .catalog {
    padding: 7px 8px;
    border-radius: $borderRadius;
    cursor: pointer;
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;

    &:hover {
      background-color: #f5f5f5;
    }

    &.active {
      color: $themeColor;
      background-color: rgba($color: $themeColor, $alpha: .05);
      border-right: 2px solid $themeColor;
      font-weight: 700;
    }

    & + .catalog {
      margin-top: 3px;
    }
  }
  .empty-catalog {
    padding: 12px 4px;
    font-size: 12px;
    color: #999;
    text-align: center;
  }
}
.content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
  padding-right: 4px;

  &:hover .insert-all {
    opacity: 1;
    transition: opacity $transitionDelay;
  }
}
.types {
  display: flex;

  .type {
    border-radius: $borderRadius;
    padding: 3px 8px;
    font-size: 12px;
    cursor: pointer;

    & + .type {
      margin-left: 4px;
    }

    &.active {
      color: $themeColor;
      background-color: rgba($color: $themeColor, $alpha: .05);
      font-weight: 700;
    }

    &:hover {
      background-color: #f5f5f5;
    }
  }
}
.insert-all {
  opacity: 0;
  font-size: 12px;
  color: $themeColor;
  text-decoration: underline;
  cursor: pointer;
}
.list {
  flex: 1;
  min-height: 0;
  padding: 2px;
  margin-right: -10px;
  padding-right: 10px;
  overflow: auto;
  @include flex-grid-layout();
}
.slide-item {
  position: relative;
  @include flex-grid-layout-children(2, 48%);

  &:hover .btns {
    opacity: 1;
  }

  &:hover .thumbnail {
    outline-color: $themeColor;
  }

  .btns {
    @include absolute-0();

    flex-direction: column;
    justify-content: center;
    align-items: center;
    display: flex;
    background-color: rgba($color: #000, $alpha: .25);
    opacity: 0;
    transition: opacity $transitionDelay;
    border-radius: $borderRadius;
  }

  .thumbnail {
    outline: 2px solid $borderColor;
    transition: outline $transitionDelay;
    border-radius: $borderRadius;
    cursor: pointer;
  }
}
</style>
