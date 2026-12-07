import type { Directive, DirectiveBinding } from 'vue'
import tippy, { type Instance, type Placement } from 'tippy.js'

import './tooltip.scss'

const TOOLTIP_INSTANCE = 'TOOLTIP_INSTANCE'

interface CustomHTMLElement extends HTMLElement {
  [TOOLTIP_INSTANCE]?: Instance
}

type Delay = number | [number | null, number | null]

interface BindingValue {
  content: string
  placement?: Placement
  delay?: Delay
}

const plainTooltipText = (raw: string): string => {
  if (!raw) return ''
  if (typeof DOMParser !== 'undefined' && raw.includes('<') && raw.includes('>')) {
    const doc = new DOMParser().parseFromString(raw.replace(/<br\s*\/?>/gi, ' '), 'text/html')
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim()
  }
  return raw.replace(/\s+/g, ' ').trim()
}

const syncAccessibleLabel = (el: HTMLElement, content: string) => {
  const label = plainTooltipText(content)
  if (!label) {
    if (el.dataset.tooltipAria === '1') {
      el.removeAttribute('aria-label')
      delete el.dataset.tooltipAria
    }
    return
  }
  // Give icon-only tooltip controls an accessible name without overriding explicit aria-labels or visible text
  if (el.dataset.tooltipAria === '1' || (!el.hasAttribute('aria-label') && !el.textContent?.trim())) {
    el.setAttribute('aria-label', label)
    el.dataset.tooltipAria = '1'
  }
}

const TooltipDirective: Directive = {
  mounted(el: CustomHTMLElement, binding: DirectiveBinding<BindingValue | string>) {
    let content = ''
    let placement: Placement = 'top'
    let delay: Delay = [300, 0]

    if (typeof binding.value === 'string') {
      content = binding.value
    }
    else {
      content = binding.value.content
      if (binding.value.placement !== undefined) placement = binding.value.placement
      if (binding.value.delay !== undefined) delay = binding.value.delay
    }

    syncAccessibleLabel(el, content)

    el[TOOLTIP_INSTANCE] = tippy(el, {
      content,
      theme: 'tooltip',
      duration: 100,
      animation: 'scale',
      allowHTML: true,
      placement,
      delay,
    })
  },

  updated(el: CustomHTMLElement, binding: DirectiveBinding<BindingValue | string>) {
    let content = ''
    if (typeof binding.value === 'string') {
      content = binding.value
    }
    else {
      content = binding.value.content
    }
    syncAccessibleLabel(el, content)
    if (el[TOOLTIP_INSTANCE]) el[TOOLTIP_INSTANCE].setContent(content)
  },
  
  unmounted(el: CustomHTMLElement) {
    if (el[TOOLTIP_INSTANCE]) el[TOOLTIP_INSTANCE].destroy()
  },
}

export default TooltipDirective