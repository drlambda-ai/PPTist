import '@/embed'
import { initLocale } from './i18n'
import { runBootSequence } from './utils/boot'

function renderBootFailure() {
  const root = document.getElementById('app')
  if (!root) return
  root.replaceChildren()
  const box = document.createElement('div')
  box.className = 'first-screen-loading'
  box.setAttribute('role', 'alert')
  const msg = document.createElement('p')
  msg.textContent = 'Failed to load editor. Please reload.'
  msg.style.cssText = 'font: 14px/1.5 sans-serif; color: #374151; text-align: center; margin: 0 0 12px;'
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.textContent = 'Reload'
  btn.style.cssText = 'padding: 6px 14px; border-radius: 6px; border: 1px solid #d1d5db; background: #fff; cursor: pointer; font: 13px sans-serif;'
  btn.addEventListener('click', () => window.location.reload())
  box.append(msg, btn)
  root.append(box)
}

// Catalogs must load before components and module-level panel labels evaluate t().
void runBootSequence({
  initLocale,
  loadBootstrap: () => import('./bootstrap'),
  onFatal: error => {
    console.error('Editor boot failed:', error)
    renderBootFailure()
  },
})
