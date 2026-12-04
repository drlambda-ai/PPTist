<template>
  <div class="toolbar" :dir="direction">
    <Tabs 
      :tabs="currentTabs" 
      :value="toolbarState" 
      card 
      @update:value="key => setToolbarState(key as ToolbarStates)"
    />
    <div class="content">
      <component :is="currentPanelComponent"></component>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { t, direction } from '@/i18n'

import { computed, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore } from '@/store'
import { ToolbarStates } from '@/types/toolbar'
import { resolveToolbarMode } from '@/utils/slideGuards'

import ElementStylePanel from './ElementStylePanel/index.vue'
import ElementPositionPanel from './ElementPositionPanel.vue'
import ElementAnimationPanel from './ElementAnimationPanel.vue'
import SlideDesignPanel from './SlideDesignPanel/index.vue'
import SlideAnimationPanel from './SlideAnimationPanel.vue'
import MultiPositionPanel from './MultiPositionPanel.vue'
import MultiStylePanel from './MultiStylePanel.vue'
import Tabs from '@/components/Tabs.vue'

const mainStore = useMainStore()
const { activeElementIdList, activeElementList, activeGroupElementId, handleElement, toolbarState } = storeToRefs(mainStore)

const elementTabs = [
  { label: t('样式'), key: ToolbarStates.EL_STYLE },
  { label: t('位置'), key: ToolbarStates.EL_POSITION },
  { label: t('动画'), key: ToolbarStates.EL_ANIMATION },
]
const slideTabs = [
  { label: t('设计'), key: ToolbarStates.SLIDE_DESIGN },
  { label: t('切换'), key: ToolbarStates.SLIDE_ANIMATION },
  { label: t('动画'), key: ToolbarStates.EL_ANIMATION },
]
const multiSelectTabs = [
  { label: t('样式（多选）'), key: ToolbarStates.MULTI_STYLE },
  { label: t('位置（多选）'), key: ToolbarStates.MULTI_POSITION },
]

const setToolbarState = (value: ToolbarStates) => {
  mainStore.setToolbarState(value)
}

const currentTabs = computed(() => {
  const mode = resolveToolbarMode({
    activeElementIdList: activeElementIdList.value,
    activeElementList: activeElementList.value,
    activeGroupElementId: activeGroupElementId.value,
    handleElement: handleElement.value,
  })
  if (mode === 'slide') return slideTabs
  if (mode === 'multi') return multiSelectTabs
  return elementTabs
})

watch(currentTabs, () => {
  const currentTabsValue: ToolbarStates[] = currentTabs.value.map(tab => tab.key)
  if (!currentTabsValue.includes(toolbarState.value)) {
    mainStore.setToolbarState(currentTabsValue[0])
  }
}, { immediate: true })

const currentPanelComponent = computed(() => {
  if (
    !handleElement.value &&
    [ToolbarStates.EL_STYLE, ToolbarStates.EL_POSITION].includes(toolbarState.value)
  ) {
    return SlideDesignPanel
  }

  const panelMap = {
    [ToolbarStates.EL_STYLE]: ElementStylePanel,
    [ToolbarStates.EL_POSITION]: ElementPositionPanel,
    [ToolbarStates.EL_ANIMATION]: ElementAnimationPanel,
    [ToolbarStates.SLIDE_DESIGN]: SlideDesignPanel,
    [ToolbarStates.SLIDE_ANIMATION]: SlideAnimationPanel,
    [ToolbarStates.MULTI_STYLE]: MultiStylePanel,
    [ToolbarStates.MULTI_POSITION]: MultiPositionPanel,
  }
  return panelMap[toolbarState.value] || null
})
</script>

<style lang="scss" scoped>
.toolbar {
  border-left: solid 1px $borderColor;
  background-color: #fff;
  display: flex;
  flex-direction: column;
}
.content {
  padding: 12px;
  font-size: 13px;

  @include overflow-overlay();
}
</style>