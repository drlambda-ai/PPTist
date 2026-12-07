<template>
  <Select
    class="font-select"
    :value="richTextAttrs.fontname"
    search
    :searchLabel="t('搜索字体')"
    @update:value="value => emitRichTextCommand('fontname', value as string)"
    :options="FONTS"
  />
  <Select
    class="fontsize-select"
    :value="richTextAttrs.fontsize"
    search
    :searchLabel="t('搜索字号')"
    @update:value="value => emitRichTextCommand('fontsize', value as string)"
    :options="fontSizeOptions.map(item => ({ label: item, value: item }))"
  />

  <div class="divider"></div>

  <Popover trigger="click">
    <template #content>
      <ColorPicker :modelValue="richTextAttrs.color" @update:modelValue="value => emitRichTextCommand('color', value)" />
    </template>
    <button type="button" class="toolbar-btn text-color-btn" :aria-label="t('文字颜色')">
      <i-icon-park-outline:text aria-hidden="true" />
      <span class="text-color-block" :class="{ white: isPureWhiteColor(richTextAttrs.color) }">
        <span class="text-color-block-content" :style="{ backgroundColor: richTextAttrs.color }"></span>
      </span>
    </button>
  </Popover>
  <button
    type="button"
    class="toolbar-btn"
    :class="{ active: richTextAttrs.bold }"
    :aria-label="t('加粗')"
    @click="emitRichTextCommand('bold')"
  ><i-icon-park-outline:text-bold aria-hidden="true" /></button>
  <button
    type="button"
    class="toolbar-btn"
    :class="{ active: richTextAttrs.em }"
    :aria-label="t('斜体')"
    @click="emitRichTextCommand('em')"
  ><i-icon-park-outline:text-italic aria-hidden="true" /></button>
  <button
    type="button"
    class="toolbar-btn"
    :class="{ active: richTextAttrs.underline }"
    :aria-label="t('下划线')"
    @click="emitRichTextCommand('underline')"
  ><i-icon-park-outline:text-underline aria-hidden="true" /></button>

  <div class="divider"></div>

  <button
    type="button"
    class="toolbar-btn"
    :class="{ active: richTextAttrs.align === 'left' }"
    :aria-label="t('左对齐')"
    @click="emitRichTextCommand('align', 'left')"
  ><i-icon-park-outline:align-text-left aria-hidden="true" /></button>
  <button
    type="button"
    class="toolbar-btn"
    :class="{ active: richTextAttrs.align === 'center' }"
    :aria-label="t('居中对齐')"
    @click="emitRichTextCommand('align', 'center')"
  ><i-icon-park-outline:align-text-center aria-hidden="true" /></button>
  <button
    type="button"
    class="toolbar-btn"
    :class="{ active: richTextAttrs.align === 'right' }"
    :aria-label="t('右对齐')"
    @click="emitRichTextCommand('align', 'right')"
  ><i-icon-park-outline:align-text-right aria-hidden="true" /></button>
  <button
    type="button"
    class="toolbar-btn"
    :class="{ active: (richTextAttrs.align as string) === 'justify' }"
    :aria-label="t('两端对齐')"
    @click="emitRichTextCommand('align', 'justify')"
  ><i-icon-park-outline:align-text-both aria-hidden="true" /></button>

  <div class="divider"></div>

  <button type="button" class="toolbar-btn" :aria-label="t('清除格式')" @click="emitRichTextCommand('clear')">
    <i-icon-park-outline:format aria-hidden="true" />
  </button>
</template>

<script lang="ts" setup>
import tinycolor from 'tinycolor2'
import { storeToRefs } from 'pinia'
import { useMainStore } from '@/store'
import { FONTS } from '@/configs/font'
import emitter, { EmitterEvents } from '@/utils/emitter'

import Select from '@/components/Select.vue'
import Popover from '@/components/Popover.vue'
import ColorPicker from '@/components/ColorPicker/index.vue'

const { richTextAttrs } = storeToRefs(useMainStore())

const fontSizeOptions = [
  '12px', '14px', '16px', '18px', '20px', '22px', '24px', '28px', '32px',
  '36px', '40px', '44px', '48px', '54px', '60px', '66px', '72px', '76px',
  '80px', '88px', '96px', '104px', '112px', '120px',
]

const emitRichTextCommand = (command: string, value?: string) => {
  emitter.emit(EmitterEvents.RICH_TEXT_COMMAND, { action: { command, value } })
}

const isPureWhiteColor = (color?: string) => {
  const rgba = tinycolor(color).toRgb()
  return rgba.r === 255 && rgba.g === 255 && rgba.b === 255 && rgba.a === 1
}
</script>

<style lang="scss" scoped>
.toolbar-btn {
  min-width: 30px;
  height: 30px;
  flex-shrink: 0;
  padding: 0 5px;
  border: 0;
  font-size: 16px;
  color: $textColor;
  background-color: transparent;
  display: inline-flex;
  justify-content: center;
  align-items: center;
  white-space: nowrap;
  border-radius: $borderRadius;
  cursor: pointer;

  &:hover {
    background-color: $lightGray;
  }

  &.active {
    background-color: rgba($color: $themeColor, $alpha: .12);
    color: $themeColor;
  }
}
.text-color-btn {
  flex-direction: column;
  font-size: 13px;

  .text-color-block {
    width: 15px;
    height: 4px;
    margin-top: 1px;
    background: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAAXNSR0IArs4c6QAAACdJREFUGFdjfPbs2X8GBgYGSUlJEMXAiCHw//9/sIrnz59DVKALAADNxxVfaiODNQAAAABJRU5ErkJggg==);

    &.white {
      height: 5px;
      border: 1px solid #ddd;
    }
  }

  .text-color-block-content {
    width: 100%;
    height: 100%;
    display: block;
  }
}
.font-select {
  width: 110px;
  margin-right: 1px;
}
.fontsize-select {
  width: 80px;
}
.divider {
  width: 1px;
  height: 18px;
  background-color: $borderColor;
  margin: 0 4px;
  flex-shrink: 0;
}

::v-deep(.select) {
  height: 30px;
  border: 0;
  background-color: #f9f9f9;

  .selector {
    height: 30px;
    line-height: 30px;
  }
  .icon {
    height: 30px;
  }
}
</style>
