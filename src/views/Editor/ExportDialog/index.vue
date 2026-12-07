<template>
  <div class="export-dialog">
    <ul v-if="exportLocked" class="locked-formats">
      <li v-for="tab in tabs" :key="tab.key">
        <Button @click="tab.key === 'keynote' && host?.canExportKeynote ? host.canExportKeynote() : host?.canExport()">
          <i-icon-park-outline:lock aria-hidden="true" />
          {{ tab.label }} ({{ tab.key === 'keynote' ? 'Pro' : 'Plus' }})
        </Button>
      </li>
    </ul>
    <template v-else>
      <Tabs
        :tabs="tabs"
        :value="dialogForExport"
        card
        @update:value="key => setDialogForExport(key as DialogForExportTypes)"
      />
      <div class="content">
        <component
          :is="currentDialogComponent"
          :mode="dialogForExport === 'keynote' ? 'keynote' : 'pptx'"
          @close="setDialogForExport('')"
        ></component>
      </div>
    </template>
  </div>
</template>

<script lang="ts" setup>
import { t } from '@/i18n'

import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore } from '@/store'
import type { DialogForExportTypes } from '@/types/export'

import ExportImage from './ExportImage.vue'
import ExportJSON from './ExportJSON.vue'
import ExportPDF from './ExportPDF.vue'
import ExportPPTX from './ExportPPTX.vue'
import ExportSpecificFile from './ExportSpecificFile.vue'
import Tabs from '@/components/Tabs.vue'
import Button from '@/components/Button.vue'
import { exportLocked, host } from '@/embed'

interface TabItem {
  key: DialogForExportTypes
  label: string
}

const mainStore = useMainStore()
const { dialogForExport } = storeToRefs(mainStore)

const setDialogForExport = mainStore.setDialogForExport

const tabs: TabItem[] = [
  { key: 'pptist', label: t('导出 PPTIST 文件') },
  { key: 'pptx', label: t('导出 PPTX') },
  { key: 'keynote', label: t('导出 Keynote') },
  { key: 'image', label: t('导出图片') },
  { key: 'json', label: t('导出 JSON') },
  { key: 'pdf', label: t('打印 / 导出 PDF') },
]

const currentDialogComponent = computed<unknown>(() => {
  const dialogMap = {
    'image': ExportImage,
    'json': ExportJSON,
    'pdf': ExportPDF,
    'pptx': ExportPPTX,
    'keynote': ExportPPTX,
    'pptist': ExportSpecificFile,
  }
  if (dialogForExport.value) return dialogMap[dialogForExport.value] || null
  return null
})
</script>

<style lang="scss" scoped>
.export-dialog {
  margin: -20px;

  :deep(.configs) {
    width: 100%;
    max-width: 560px;

    .title {
      flex: 0 0 140px;
      padding-inline-end: 12px;
      box-sizing: border-box;
    }
    .radio-group {
      align-items: stretch;
    }
  }
}
.locked-formats {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 44px 16px 16px;
  list-style: none;

  li > button {
    width: 100%;
    text-align: start;
  }
}
.content {
  height: 460px;
  padding: 12px;
  font-size: 13px;

  @include overflow-overlay();
}
</style>