export interface BootOptions {
  initLocale: (timeoutMs?: number) => Promise<void>
  loadBootstrap: () => Promise<unknown>
  onFatal: (error: unknown) => void
  localeTimeoutMs?: number
  retryDelayMs?: number
}

const DEFAULT_LOCALE_TIMEOUT_MS = 5_000
const DEFAULT_RETRY_DELAY_MS = 800

function wait(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function isCssPreloadError(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith('Unable to preload CSS')
}

export async function runBootSequence({
  initLocale,
  loadBootstrap,
  onFatal,
  localeTimeoutMs = DEFAULT_LOCALE_TIMEOUT_MS,
  retryDelayMs = DEFAULT_RETRY_DELAY_MS,
}: BootOptions): Promise<boolean> {
  try {
    await initLocale(localeTimeoutMs)
  }
  catch {
    // initLocale handles its own fallback to English; never block editor boot.
  }

  try {
    await loadBootstrap()
    return true
  }
  catch (firstError) {
    // Vite marks failed CSS preload URLs in a module-scoped `seen` set, so an
    // in-place retry skips the stylesheet and mounts an unstyled editor.
    if (isCssPreloadError(firstError)) {
      onFatal(firstError)
      return false
    }
    await wait(retryDelayMs)
    try {
      await loadBootstrap()
      return true
    }
    catch (error) {
      onFatal(error)
      return false
    }
  }
}
