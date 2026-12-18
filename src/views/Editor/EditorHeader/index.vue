<template>
  <div class="editor-header">
    <div class="left">
      <Popover trigger="click" placement="bottom-start" v-model:value="mainMenuVisible">
        <template #content>
          <div class="main-menu">
            <div class="ai-menu" @click="openAIPPTDialog(); mainMenuVisible = false">
              <div class="icon"><i-custom:click /></div>
              <div class="aippt-content">
                <div class="aippt"><span>ChatSlide</span></div>
                <div class="aippt-subtitle">{{ t('输入一句话，智能生成演示文稿') }}</div>
              </div>
            </div>
          </div>
          <Divider :margin="10" />
          <div class="import-section">
            <div class="import-label">{{ t('导入文件') }}</div>
            <div class="import-grid">
              <FileInput class="import-block" accept=".pptx,.ppsx,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.presentationml.slideshow" @change="files => {
                importPPTXFile(files)
                mainMenuVisible = false
              }">
                <span class="icon"><i-custom:file-ppt /></span>
                <span class="label">PPTX</span>
                <span class="sub-label">{{ t('（仅供测试）') }}</span>
              </FileInput>
              <FileInput class="import-block" accept=".json" @change="files => {
                importJSON(files)
                mainMenuVisible = false
              }">
                <span class="icon"><i-custom:file-jpg /></span>
                <span class="label">JSON</span>
                <span class="sub-label">{{ t('（仅供测试）') }}</span>
              </FileInput>
              <FileInput class="import-block" accept=".pptist" @change="files => {
                importSpecificFile(files)
                mainMenuVisible = false
              }">
                <span class="icon"><i-custom:file-pptist /></span>
                <span class="label">PPTIST</span>
                <span class="sub-label">{{ t('（专属格式）') }}</span>
              </FileInput>
            </div>
          </div>
          <Divider :margin="10" />
          <PopoverMenuItem class="popover-menu-item" @click="setDialogForExport('pptx')"><i-icon-park-outline:lock v-if="exportLocked" class="icon" aria-hidden="true" /><i-icon-park-outline:download v-else class="icon" aria-hidden="true" /> {{ t('导出文件') }}<span v-if="exportLocked"> (Plus)</span></PopoverMenuItem>
          <Divider :margin="10" />
          <PopoverMenuItem class="popover-menu-item" @click="resetSlides(); mainMenuVisible = false"><i-icon-park-outline:refresh class="icon" /> {{ t('重置幻灯片') }}</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="openMarkupPanel(); mainMenuVisible = false"><i-icon-park-outline:mark class="icon" /> {{ t('幻灯片类型标注') }}</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="mainMenuVisible = false; hotkeyDrawerVisible = true"><i-icon-park-outline:command class="icon" /> {{ t('快捷操作') }}</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="goLink('https://github.com/pipipi-pikachu/PPTist/issues')"><i-icon-park-outline:comment class="icon" /> {{ t('意见反馈') }}</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="goLink('https://github.com/pipipi-pikachu/PPTist/blob/master/doc/Q&A.md')"><i-icon-park-outline:helpcenter class="icon" /> {{ t('常见问题') }}</PopoverMenuItem>
          <Divider :margin="10" />
          <div class="statement">{{ t('注：本站仅作测试/演示，不提供任何形式的服务') }}</div>
        </template>
        <div class="menu-item" role="button" tabindex="0" :aria-label="t('主菜单')" @keydown="activateOnKey"><i-icon-park-outline:hamburger-button class="icon" aria-hidden="true" /></div>
      </Popover>

      <div class="title">
        <Input 
          class="title-input" 
          ref="titleInputRef"
          v-model:value="titleValue" 
          @blur="handleUpdateTitle()" 
          v-if="editingTitle" 
        ></Input>
        <div 
          class="title-text"
          @click="startEditTitle()"
          :title="title"
          v-else
        >{{ title }}</div>
      </div>
    </div>

    <div class="right">
      <div class="group-menu-item">
        <div class="menu-item" role="button" tabindex="0" v-tooltip="t('幻灯片放映（F5）')" :aria-label="t('幻灯片放映（F5）')" @click="enterScreening()" @keydown="activateOnKey">
          <i-icon-park-outline:ppt class="icon" aria-hidden="true" />
        </div>
        <Popover trigger="click" center>
          <template #content>
            <PopoverMenuItem class="popover-menu-item" @click="enterScreeningFromStart()"><i-icon-park-outline:slide-two class="icon" /> {{ t('从头开始') }}</PopoverMenuItem>
            <PopoverMenuItem class="popover-menu-item" @click="enterScreening()"><i-icon-park-outline:ppt class="icon" /> {{ t('从当前页开始') }}</PopoverMenuItem>
          </template>
          <div class="arrow-btn" role="button" tabindex="0" :aria-label="t('幻灯片放映选项')" @keydown="activateOnKey"><i-icon-park-outline:down class="arrow" aria-hidden="true" /></div>
        </Popover>
      </div>
      <button
        type="button"
        class="menu-item assistant-toggle"
        v-tooltip="t('AI 生成与修改（可上传公司模板和资料）')"
        :aria-expanded="mainStore.showTemplateDeckPanel"
        :aria-label="t('AI Assistant')"
        @click="toggleTemplateDeckPanel()"
      >
        <template v-if="chatslide">
          <img class="brand" :src="CHATSLIDE_LOGO" alt="" />
          <span class="label">{{ t('AI Assistant') }}</span>
        </template>
        <span v-else class="text ai">AI</span>
      </button>
      <div class="menu-item" v-if="chatslide?.classic" @click="chatslide.classic()">
        <span class="label">{{ t('经典编辑器') }}</span>
      </div>
      <div
        class="menu-item primary"
        :class="{ disabled: goingToScripts }"
        :aria-busy="goingToScripts"
        v-if="chatslide?.goto"
        @click="handleGotoScripts()"
      >
        <i-icon-park-outline:loading-four v-if="goingToScripts" class="icon spin" />
        <span class="label">{{ t('演讲稿') }} →</span>
      </div>
      <button type="button" class="menu-item export-button" v-tooltip="exportLabel" :aria-label="exportLabel" @click="setDialogForExport('pptx')">
        <i-icon-park-outline:download class="icon" aria-hidden="true" />
        <i-icon-park-outline:lock v-if="exportLocked" class="export-lock" aria-hidden="true" />
      </button>
      <div class="menu-item" role="button" tabindex="0" v-if="chatslide?.share" v-tooltip="t('分享')" :aria-label="t('分享')" @click="shareDeck(t, m => message.success(m))" @keydown="activateOnKey">
        <i-icon-park-outline:share class="icon" aria-hidden="true" />
      </div>
      <!-- AGPL-3.0: users of the hosted editor get its source (inside ChatSlide: our fork, as deployed) -->
      <a class="github-link" v-tooltip="chatslide ? 'Source code (AGPL-3.0) · © pipipi-pikachu' : 'Copyright © 2020-PRESENT pipipi-pikachu'" :aria-label="'Source code (AGPL-3.0)'" :href="chatslide ? 'https://github.com/drlambda-ai/PPTist' : 'https://github.com/pipipi-pikachu/PPTist'" target="_blank" rel="noopener">
        <div class="menu-item"><i-icon-park-outline:github class="icon" /></div>
      </a>
    </div>

    <Drawer
      :width="320"
      v-model:visible="hotkeyDrawerVisible"
      placement="right"
    >
      <HotkeyDoc />
      <template v-slot:title>{{ t('快捷操作') }}</template>
    </Drawer>

    <FullscreenSpin :loading="exporting" :tip="t('正在导入...')" />
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { storeToRefs } from 'pinia'
import { t } from '@/i18n'
import { useMainStore, useSlidesStore } from '@/store'
import useScreening from '@/hooks/useScreening'
import useImport from '@/hooks/useImport'
import useSlideHandler from '@/hooks/useSlideHandler'
import type { DialogForExportTypes } from '@/types/export'

import HotkeyDoc from './HotkeyDoc.vue'
import FileInput from '@/components/FileInput.vue'
import FullscreenSpin from '@/components/FullscreenSpin.vue'
import Drawer from '@/components/Drawer.vue'
import Input from '@/components/Input.vue'
import Popover from '@/components/Popover.vue'
import PopoverMenuItem from '@/components/PopoverMenuItem.vue'
import Divider from '@/components/Divider.vue'
import { exportLocked, host as chatslide, shareDeck } from '@/embed'
import message from '@/utils/message'
const CHATSLIDE_LOGO = '/images/Chatslide-favicon.svg' // ChatSlide serves it (same origin); not bundled

const mainStore = useMainStore()
const slidesStore = useSlidesStore()
const { title } = storeToRefs(slidesStore)
const { enterScreening, enterScreeningFromStart } = useScreening()
const { importSpecificFile, importPPTXFile, importJSON, exporting } = useImport()
const { resetSlides } = useSlideHandler()

const exportLabel = computed(() => exportLocked.value ? `${t('导出')} (Plus)` : t('导出'))
const mainMenuVisible = ref(false)
const hotkeyDrawerVisible = ref(false)
const goingToScripts = ref(false)
const editingTitle = ref(false)
const titleValue = ref('')
const titleInputRef = useTemplateRef<InstanceType<typeof Input>>('titleInputRef')

const startEditTitle = () => {
  titleValue.value = title.value
  editingTitle.value = true
  nextTick(() => titleInputRef.value?.focus())
}

const handleUpdateTitle = () => {
  slidesStore.setTitle(titleValue.value)
  editingTitle.value = false
}

const goLink = (url: string) => {
  window.open(url)
  mainMenuVisible.value = false
}

const setDialogForExport = (type: DialogForExportTypes) => {
  mainStore.setDialogForExport(type)
  mainMenuVisible.value = false
}

const openMarkupPanel = () => {
  mainStore.setMarkupPanelState(true)
}

const openAIPPTDialog = () => {
  mainStore.setAIPPTDialogState(true)
}

const toggleTemplateDeckPanel = () => {
  mainStore.setTemplateDeckPanelState(!mainStore.showTemplateDeckPanel)
}

const activateOnKey = (e: KeyboardEvent) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    e.stopPropagation()
    ;(e.currentTarget as HTMLElement | null)?.click()
  }
}

const handleGotoScripts = async () => {
  if (!chatslide?.goto || goingToScripts.value) return
  goingToScripts.value = true
  try {
    await chatslide.goto('scripts')
  } finally {
    goingToScripts.value = false
  }
}
</script>

<style lang="scss" scoped>
.editor-header {
  background-color: #fff;
  user-select: none;
  border-bottom: 1px solid $borderColor;
  display: flex;
  justify-content: space-between;
  padding: 0 5px;
}
.left, .right {
  display: flex;
  justify-content: center;
  align-items: center;
}
.left, .title {
  min-width: 0;
}
.assistant-toggle {
  border: 0;
  background: transparent;
  color: $themeColor;
  gap: 5px;
  font-weight: 600;
}
.export-lock {
  position: absolute;
  top: 2px;
  right: 1px;
  font-size: 11px;
  color: #8b5cf6;
}
.export-button {
  position: relative;
  border: 0;
  background: transparent;
}
.menu-item.primary {
  background-color: #8b5cf6; // ChatSlide's primary purple
  color: #fff;
  margin-left: 6px;
  gap: 5px;

  &:hover {
    background-color: #7c3aed;
  }

  &.disabled {
    opacity: 0.7;
    cursor: wait;
    pointer-events: none;
  }

  .spin {
    color: #fff;
    font-size: 14px;
    animation: header-spin 1s linear infinite;
  }
}
@keyframes header-spin {
  to {
    transform: rotate(360deg);
  }
}
.menu-item .brand {
  width: 22px;
  height: 22px;
}
.menu-item .label {
  white-space: nowrap;
}
.menu-item {
  height: 30px;
  display: flex;
  justify-content: center;
  align-items: center;
  font-size: 14px;
  padding: 0 10px;
  border-radius: $borderRadius;
  cursor: pointer;

  .icon {
    font-size: 18px;
    color: #666;
  }
  .text {
    width: 18px;
    text-align: center;
    font-size: 17px;
  }
  .ai {
    background: linear-gradient(270deg, #d897fd, #33bcfc);
    background-clip: text;
    color: transparent;
    font-weight: 700;
  }

  &:hover {
    background-color: #f1f1f1;
  }
}
.popover-menu-item {
  display: flex;
  padding: 8px 10px;

  .icon {
    font-size: 18px;
    margin-right: 10px;
  }
}
.statement {
  font-size: 12px;
  color: #999;
  padding: 8px 10px;
  font-style: italic;
}
.main-menu {
  width: 300px;
}
.ai-menu {
  background: linear-gradient(270deg, #f8edff, #d4f1ff);
  color: $themeColor;
  border-radius: $borderRadius;
  padding: 12px 16px;
  display: flex;
  align-items: center;
  cursor: pointer;

  .icon {
    font-size: 22px;
    margin-right: 16px;
  }
  .aippt-content {
    display: flex;
    flex-direction: column;
  }
  .aippt {
    font-weight: 700;
    font-size: 16px;

    span {
      background: linear-gradient(270deg, #d897fd, #33bcfc);
      background-clip: text;
      color: transparent;
    }
  }
  .aippt-subtitle {
    font-size: 12px;
    color: #777;
    margin-top: 5px;
  }
}

.import-section {
  padding: 5px 0;

  .import-label {
    font-size: 12px;
    color: #999;
    margin-bottom: 6px;
  }
  .import-grid {
    display: flex;
    gap: 8px;
    justify-content: space-between;
  }
  .import-block {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 12px 8px;
    border-radius: $borderRadius;
    border: 1px solid $borderColor;
    transition: background-color .2s;
    cursor: pointer;
  
    &:hover {
      background-color: #f1f1f1;
    }
    .icon {
      font-size: 24px;
      margin-bottom: 2px;
    }
    .label {
      font-size: 12px;
      text-align: center;
    }
    .sub-label {
      font-size: 10px;
      color: #999;
    }
  }
}

.group-menu-item {
  height: 30px;
  display: flex;
  margin: 0 8px;
  padding: 0 2px;
  border-radius: $borderRadius;

  &:hover {
    background-color: #f1f1f1;
  }

  .menu-item {
    padding: 0 3px;
  }
  .arrow-btn {
    display: flex;
    justify-content: center;
    align-items: center;
    cursor: pointer;
  }
}
.title {
  height: 30px;
  margin-left: 2px;
  font-size: 13px;

  .title-input {
    max-width: 100%;
    width: 200px;
    height: 100%;
    padding-left: 0;
    padding-right: 0;

    ::v-deep(input) {
      height: 28px;
      line-height: 28px;
    }
  }
  .title-text {
    min-width: 20px;
    max-width: 400px;
    line-height: 30px;
    padding: 0 6px;
    border-radius: $borderRadius;
    cursor: pointer;

    @include ellipsis-oneline();

    &:hover {
      background-color: #f1f1f1;
    }
  }
}
.github-link {
  display: inline-block;
  height: 30px;
}
</style>