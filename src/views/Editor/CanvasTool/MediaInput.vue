<template>
  <div class="media-input">
    <Tabs 
      :tabs="tabs" 
      v-model:value="type" 
      :tabsStyle="{ marginBottom: '15px' }" 
    />

    <template v-if="type === 'video'">
      <Input v-model:value="videoSrc" :placeholder="t('请输入视频地址，e.g. https://xxx.mp4')"></Input>
      <div class="btns">
        <FileInput accept="video/*" :disabled="uploading" @change="files => uploadVideo(files)">
          <Button :disabled="uploading"><i-icon-park-outline:upload /> {{ uploading ? t('Uploading…') : t('上传本地视频') }}</Button>
        </FileInput>
        <div class="group">
          <Button @click="close()" style="margin-right: 10px;">{{ t('取消') }}</Button>
          <Button type="primary" :disabled="uploading" @click="insertVideo()">{{ t('确认') }}</Button>
        </div>
      </div>
    </template>

    <template v-if="type === 'audio'">
      <Input v-model:value="audioSrc" :placeholder="t('请输入音频地址，e.g. https://xxx.mp3')"></Input>
      <div class="btns">
        <FileInput accept="audio/*" :disabled="uploading" @change="files => uploadAudio(files)">
          <Button :disabled="uploading"><i-icon-park-outline:upload /> {{ uploading ? t('Uploading…') : t('上传本地音频') }}</Button>
        </FileInput>
        <div class="group">
          <Button @click="close()" style="margin-right: 10px;">{{ t('取消') }}</Button>
          <Button type="primary" :disabled="uploading" @click="insertAudio()">{{ t('确认') }}</Button>
        </div>
      </div>
    </template>
  </div>
</template>

<script lang="ts" setup>
import { t } from '@/i18n'

import { onBeforeUnmount, ref } from 'vue'
import { host as chatslide } from '@/embed'
import message from '@/utils/message'
import { MIME_MAP } from '@/configs/mime'
import Tabs from '@/components/Tabs.vue'
import Input from '@/components/Input.vue'
import Button from '@/components/Button.vue'
import FileInput from '@/components/FileInput.vue'

const MAX_MEDIA_BYTES = 50 * 1024 * 1024

type TypeKey = 'video' | 'audio'
interface TabItem {
  key: TypeKey
  label: string
}

const emit = defineEmits<{
  (event: 'insertVideo', payload: { src: string, ext?: string }): void
  (event: 'insertAudio', payload: { src: string, ext?: string }): void
  (event: 'close'): void
}>()

const type = ref<TypeKey>('video')
const uploading = ref(false)
let unmounted = false
let uploadSeq = 0

const close = () => {
  uploadSeq++
  emit('close')
}

onBeforeUnmount(() => {
  unmounted = true
  uploadSeq++
})

const videoSrc = ref('https://videos.pexels.com/video-files/29261597/12623866_640_360_24fps.mp4')
const audioSrc = ref('https://freesound.org/data/previews/614/614107_11861866-lq.mp3')

const tabs: TabItem[] = [
  { key: 'video', label: t('视频') },
  { key: 'audio', label: t('音频') },
]

const insertVideo = () => {
  if (!videoSrc.value) return message.error(t('请先输入正确的视频地址'))
  emit('insertVideo', { src: videoSrc.value })
}

const insertAudio = () => {
  if (!audioSrc.value) return message.error(t('请先输入正确的音频地址'))
  emit('insertAudio', { src: audioSrc.value })
}

const uploadMediaFile = async (file: File): Promise<string | null> => {
  const uploader = chatslide?.uploadMedia || ((window as any).__chatslide?.uploadMedia as ((f: File) => Promise<string>) | undefined)
  if (!uploader) return URL.createObjectURL(file)
  if (file.size > MAX_MEDIA_BYTES) {
    message.error(t('{p0} is too large ({p1} MB). The limit is 50 MB.', { p0: file.name, p1: (file.size / (1024 * 1024)).toFixed(1) }))
    return null
  }
  const seq = ++uploadSeq
  uploading.value = true
  try {
    const url = await uploader(file)
    if (unmounted || seq !== uploadSeq) return null
    return url
  }
  catch {
    if (!unmounted && seq === uploadSeq) message.error(t('Could not upload {p0}. Please try again.', { p0: file.name }))
    return null
  }
  finally {
    if (seq === uploadSeq) uploading.value = false
  }
}

const uploadVideo = async (files: FileList) => {
  const file = files[0]
  if (!file || uploading.value) return
  const src = await uploadMediaFile(file)
  if (!src) return
  const ext = MIME_MAP[file.type] || ''
  emit('insertVideo', { src, ext })
}

const uploadAudio = async (files: FileList) => {
  const file = files[0]
  if (!file || uploading.value) return
  const src = await uploadMediaFile(file)
  if (!src) return
  const ext = MIME_MAP[file.type] || ''
  emit('insertAudio', { src, ext })
}
</script>

<style lang="scss" scoped>
.media-input {
  width: 480px;
}
.btns {
  margin-top: 10px;
  display: flex;
  justify-content: space-between;
}
</style>
