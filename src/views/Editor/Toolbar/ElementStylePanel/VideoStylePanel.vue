<template>
  <div class="video-style-panel">
    <div class="title">{{ t('视频预览封面') }}</div>
    <div class="background-image-wrapper">
      <FileInput @change="files => setVideoPoster(files)">
        <div class="background-image">
          <div class="content" :style="{ backgroundImage: handleVideoElement.poster ? `url(${handleVideoElement.poster})` : '' }">
            <i-icon-park-outline:plus />
          </div>
        </div>
      </FileInput>
    </div>
    <div class="row">
      <Button style="flex: 1;" @click="setVideoPosterFromFirstFrame()"><i-icon-park-outline:screenshot-one /> {{ t('设置首帧为封面') }}</Button>
    </div>
    <div class="row" v-if="handleVideoElement.poster">
      <Button style="flex: 1;" @click="updateVideo({ poster: '' })"><i-icon-park-outline:undo /> {{ t('重置封面') }}</Button>
    </div>

    <Divider />

    <div class="row switch-row">
      <div style="width: 40%;">{{ t('自动播放：') }}</div>
      <div class="switch-wrapper" style="width: 60%;">
        <Switch 
          :value="handleVideoElement.autoplay" 
          @update:value="value => updateVideo({ autoplay: value })" 
        />
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, type Ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { PPTVideoElement } from '@/types/slides'
import { getImageDataURL } from '@/utils/image'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'

import FileInput from '@/components/FileInput.vue'
import Button from '@/components/Button.vue'
import Switch from '@/components/Switch.vue'
import Divider from '@/components/Divider.vue'

const slidesStore = useSlidesStore()
const { handleElement } = storeToRefs(useMainStore())

const handleVideoElement = handleElement as Ref<PPTVideoElement>

const { addHistorySnapshot } = useHistorySnapshot()

const updateVideo = (props: Partial<PPTVideoElement>) => {
  if (!handleElement.value) return
  slidesStore.updateElement({ id: handleElement.value.id, props })
  addHistorySnapshot()
}

// 设置视频预览封面
const setVideoPoster = (files: FileList) => {
  const imageFile = files[0]
  if (!imageFile) return
  getImageDataURL(imageFile).then(dataURL => updateVideo({ poster: dataURL }))
}

let isUnmounted = false
let posterRequestId = 0
let cleanupPosterCapture: (() => void) | null = null

onBeforeUnmount(() => {
  isUnmounted = true
  cleanupPosterCapture?.()
  cleanupPosterCapture = null
})

// 获取视频首帧作为预览封面
const setVideoPosterFromFirstFrame = () => {
  const targetId = handleVideoElement.value?.id
  const src = handleVideoElement.value?.src
  if (!targetId || !src) return

  cleanupPosterCapture?.()
  cleanupPosterCapture = null

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const requestId = ++posterRequestId
  const video = document.createElement('video')
  video.crossOrigin = 'anonymous'
  video.preload = 'metadata'
  video.muted = true
  video.playsInline = true

  let frameCallbackId: number | null = null
  const cleanup = () => {
    video.removeEventListener('error', onError)
    video.removeEventListener('loadedmetadata', onLoadedMetadata)
    video.removeEventListener('loadeddata', captureFirstFrame)
    if (frameCallbackId !== null && typeof video.cancelVideoFrameCallback === 'function') {
      video.cancelVideoFrameCallback(frameCallbackId)
      frameCallbackId = null
    }
    video.removeAttribute('src')
    video.load()
    if (cleanupPosterCapture === cleanup) cleanupPosterCapture = null
  }
  cleanupPosterCapture = cleanup

  const isActiveTarget = () =>
    !isUnmounted && requestId === posterRequestId && handleElement.value?.id === targetId

  const captureFirstFrame = () => {
    frameCallbackId = null
    if (!isActiveTarget() || !video.videoWidth || !video.videoHeight) {
      cleanup()
      return
    }
    let poster = ''
    try {
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      poster = canvas.toDataURL('image/jpeg', 0.8)
    }
    catch {
      cleanup()
      return
    }
    cleanup()
    if (isActiveTarget() && poster) {
      updateVideo({ poster })
    }
  }

  const onError = () => {
    const shouldClear = isActiveTarget()
    cleanup()
    if (shouldClear) {
      updateVideo({ poster: '' })
    }
  }

  const onLoadedMetadata = () => {
    if (!isActiveTarget()) {
      cleanup()
      return
    }
    if (typeof video.requestVideoFrameCallback === 'function') {
      frameCallbackId = video.requestVideoFrameCallback(captureFirstFrame)
    }
    else if (video.readyState >= 2) {
      captureFirstFrame()
    }
    else {
      video.addEventListener('loadeddata', captureFirstFrame, { once: true })
    }
  }

  video.addEventListener('error', onError, { once: true })
  video.addEventListener('loadedmetadata', onLoadedMetadata, { once: true })

  video.src = src
}
</script>

<style lang="scss" scoped>
.row {
  width: 100%;
  display: flex;
  align-items: center;
  margin-bottom: 10px;
}
.title {
  margin-bottom: 10px;
}
.background-image-wrapper {
  margin-bottom: 10px;
}
.background-image {
  height: 0;
  padding-bottom: 56.25%;
  border: 1px dashed $borderColor;
  border-radius: $borderRadius;
  position: relative;
  transition: all $transitionDelay;

  &:hover {
    border-color: $themeColor;
    color: $themeColor;
  }

  .content {
    @include absolute-0();

    display: flex;
    justify-content: center;
    align-items: center;
    background-position: center;
    background-size: contain;
    background-repeat: no-repeat;
    cursor: pointer;
  }
}
.switch-row {
  height: 32px;
}
.switch-wrapper {
  text-align: right;
}
</style>