<template>
  <div class="export-pptx-dialog">
    <div class="thumbnails-view">
      <div class="thumbnails" ref="imageThumbnailsRef">
        <ThumbnailSlide 
          class="export-thumbnail" 
          v-for="slide in renderSlides" 
          :key="slide.id" 
          :slide="slide" 
          :size="1600" 
        />
      </div>
    </div>
    <div class="configs">
      <div v-if="isKeynote && keynoteLocked" class="keynote-locked">
        <p class="keynote-note">{{ t('Keynote export requires Pro. Downloads a .pptx file that opens directly in Apple Keynote.') }}</p>
        <Button type="primary" @click="host?.canExportKeynote?.()">
          <i-icon-park-outline:lock aria-hidden="true" /> {{ t('Upgrade to Pro') }}
        </Button>
      </div>
      <template v-else>
      <p v-if="isKeynote" class="keynote-note">{{ t('Downloads a .pptx file that opens directly in Apple Keynote.') }}</p>
      <div class="row">
        <div class="title">{{ t('导出范围：') }}</div>
        <RadioGroup
          class="config-item"
          v-model:value="rangeType"
        >
          <RadioButton style="width: 33.33%;" value="all">{{ t('全部') }}</RadioButton>
          <RadioButton style="width: 33.33%;" value="current">{{ t('当前页') }}</RadioButton>
          <RadioButton style="width: 33.33%;" value="custom">{{ t('自定义') }}</RadioButton>
        </RadioGroup>
      </div>
      <div class="row">
        <div class="title">{{ t('导出模式：') }}</div>
        <RadioGroup
          class="config-item"
          v-model:value="exportMode"
        >
          <RadioButton style="width: 50%;" value="standard">{{ t('标准版') }}</RadioButton>
          <RadioButton style="width: 50%;" value="image">{{ t('纯图版') }}</RadioButton>
        </RadioGroup>
      </div>
      <div class="row" style="margin-bottom: 32px" v-if="rangeType === 'custom'">
        <div class="title" :data-range="`（${range[0]} ~ ${range[1]}）`">{{ t('自定义范围：') }}</div>
        <Slider
          class="config-item"
          range
          :min="1"
          :max="slides.length"
          :step="1"
          v-model:value="range"
        />
      </div>
      
      <template v-if="exportMode === 'standard'">
        <div class="row">
          <div class="title">{{ t('忽略音频/视频：') }}</div>
          <div class="config-item">
            <Switch v-model:value="ignoreMedia" v-tooltip="t('导出时默认忽略音视频，若您的幻灯片中存在音视频元素，且希望将其导出到PPTX文件中，可选择关闭「忽略音视频」选项，但要注意这将会大幅增加导出用时。')" />
          </div>
        </div>
        <div class="row">
          <div class="title">{{ t('覆盖默认母版：') }}</div>
          <div class="config-item">
            <Switch v-model:value="masterOverwrite" />
          </div>
        </div>

        <div class="tip" v-if="!ignoreMedia">
          {{ t('提示：1. 支持导出格式：avi、mp4、mov、wmv、mp3、wav；2. 跨域资源无法导出。') }}
        </div>
      </template>
      </template>
    </div>
    <div
      v-if="!(isKeynote && keynoteLocked) && exportStatus.state !== 'idle'"
      class="export-status"
      :class="exportStatus.state"
      role="status"
      aria-live="polite"
    >
      <template v-if="exportStatus.state === 'success'">
        <span class="export-status-text">{{ t('Exported {p0}', { p0: exportStatus.fileName }) }}</span>
        <a
          v-if="exportStatus.downloadUrl"
          class="export-download-link"
          :href="exportStatus.downloadUrl"
          :download="exportStatus.fileName"
          rel="noopener"
          @click="handleRedownload"
        >
          {{ t('Download again') }}
        </a>
      </template>
      <span v-else class="export-status-text">{{ exportStatus.error }}</span>
    </div>
    <div class="btns">
      <Button
        v-if="!(isKeynote && keynoteLocked)"
        class="btn export"
        type="primary"
        :disabled="exporting"
        @click="execExport()"
      >
        <i-icon-park-outline:loading-four v-if="exporting" class="spin" aria-hidden="true" />
        <i-icon-park-outline:download v-else aria-hidden="true" />
        {{ exporting ? t('正在导出...') : isKeynote ? t('导出 Keynote (.pptx)') : t('导出 PPTX') }}
      </Button>
      <Button class="btn close" @click="emit('close')">{{ t('关闭') }}</Button>
    </div>

    <FullscreenSpin :loading="exporting" :tip="t('正在导出...')" />
  </div>
</template>

<script lang="ts" setup>
import { computed, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import useExport from '@/hooks/useExport'

import { host, keynoteLocked } from '@/embed'
import ThumbnailSlide from '@/views/components/ThumbnailSlide/index.vue'
import FullscreenSpin from '@/components/FullscreenSpin.vue'
import Switch from '@/components/Switch.vue'
import Slider from '@/components/Slider.vue'
import Button from '@/components/Button.vue'
import RadioButton from '@/components/RadioButton.vue'
import RadioGroup from '@/components/RadioGroup.vue'

const props = withDefaults(defineProps<{
  mode?: 'pptx' | 'keynote'
}>(), {
  mode: 'pptx',
})

const emit = defineEmits<{
  (event: 'close'): void
}>()

const isKeynote = computed(() => props.mode === 'keynote')

const { slides, currentSlide } = storeToRefs(useSlidesStore())

const { exportPPTX, exportImagePPTX, exporting, exportStatus, clearExportStatus, redownloadLastExport } = useExport()

watch(() => props.mode, () => {
  clearExportStatus()
})

onUnmounted(() => {
  clearExportStatus()
})

const handleRedownload = (event: MouseEvent) => {
  if (host?.downloadBlob && redownloadLastExport()) {
    event.preventDefault()
  }
}

const imageThumbnailsRef = useTemplateRef<HTMLElement>('imageThumbnailsRef')
const rangeType = ref<'all' | 'current' | 'custom'>('all')
const exportMode = ref<'standard' | 'image'>('standard')
const range = ref<[number, number]>([1, slides.value.length])
const masterOverwrite = ref(true)
const ignoreMedia = ref(true)

const selectedSlides = computed(() => {
  if (rangeType.value === 'all') return slides.value
  if (rangeType.value === 'current') return [currentSlide.value]
  return slides.value.filter((item, index) => {
    const [min, max] = range.value
    return index >= min - 1 && index <= max - 1
  })
})

const renderSlides = computed(() => {
  if (exportMode.value === 'standard') return []
  return selectedSlides.value
})

const execExport = () => {
  if (exporting.value) return
  if (isKeynote.value && host?.canExportKeynote && !host.canExportKeynote()) return
  const recordFormat = isKeynote.value ? 'key' : 'pptx'
  if (exportMode.value === 'standard') {
    exportPPTX(selectedSlides.value, masterOverwrite.value, ignoreMedia.value, recordFormat)
  } 
  else {
    const slideRefs = imageThumbnailsRef.value!.querySelectorAll('.export-thumbnail')
    exportImagePPTX(slideRefs, isKeynote.value ? 'key' : 'pptx-image')
  }
}
</script>

<style lang="scss" scoped>
.export-pptx-dialog {
  height: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  flex-direction: column;
  position: relative;
  overflow: hidden;
}
.thumbnails-view {
  @include absolute-0();

  &::after {
    content: '';
    background-color: #fff;
    @include absolute-0();
  }
}
.configs {
  width: 350px;
  height: calc(100% - 80px);
  display: flex;
  flex-direction: column;
  justify-content: center;
  z-index: 1;

  .row {
    display: flex;
    justify-content: center;
    align-items: center;
    margin-bottom: 25px;
  }

  .title {
    width: 100px;
    position: relative;

    &::after {
      content: attr(data-range);
      position: absolute;
      top: 20px;
      left: 0;
    }
  }
  .config-item {
    flex: 1;
  }

  .tip {
    font-size: 12px;
    color: #aaa;
    line-height: 1.8;
    margin-top: 10px;
  }
  .keynote-note {
    font-size: 13px;
    color: #666;
    line-height: 1.6;
    margin: 0 0 18px;
  }
  .keynote-locked {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 12px;
  }
}
.spin {
  animation: export-spin 1s linear infinite;
}
@keyframes export-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
.export-status {
  width: 350px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 12px;
  line-height: 1.5;
  text-align: center;
  z-index: 1;

  &.success {
    background-color: #f0fdf4;
    border: 1px solid #bbf7d0;
    color: #166534;
  }
  &.error {
    background-color: #fef2f2;
    border: 1px solid #fecaca;
    color: #b91c1c;
  }
}
.export-status-text {
  word-break: break-word;
}
.export-download-link {
  color: inherit;
  font-weight: 600;
  text-decoration: underline;
  white-space: nowrap;
}
.btns {
  width: 300px;
  height: 80px;
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1;

  .export {
    flex: 1;
  }
  .close {
    width: 100px;
    margin-left: 10px;
  }
}
</style>