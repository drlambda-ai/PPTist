export interface MediaPlaybackElement {
  readonly paused: boolean
  play(): Promise<void> | void
  pause(): void
}

export interface MediaPlaybackOptions {
  getElement: () => MediaPlaybackElement | null | undefined
  onPausedChange: (paused: boolean) => void
  onPlaySuccess?: () => void
  onPauseSuccess?: () => void
  onPlaybackError?: (error: unknown) => void
}

export interface MediaPlaybackController {
  play: () => Promise<boolean>
  pause: () => boolean
  toggle: () => Promise<boolean>
  onPlay: () => void
  onPause: () => void
  sync: () => void
  reset: () => void
  dispose: () => void
}

const getErrorName = (error: unknown): string => {
  if (typeof error === 'object' && error !== null && 'name' in error) {
    const name = (error as { name?: unknown }).name
    if (typeof name === 'string') return name
  }
  return ''
}

export const isAbortPlaybackError = (error: unknown): boolean => {
  return getErrorName(error) === 'AbortError'
}

export const isNotAllowedPlaybackError = (error: unknown): boolean => {
  return getErrorName(error) === 'NotAllowedError'
}

export const createMediaPlaybackController = (
  options: MediaPlaybackOptions,
): MediaPlaybackController => {
  const {
    getElement,
    onPausedChange,
    onPlaySuccess,
    onPauseSuccess,
    onPlaybackError,
  } = options

  let disposed = false
  let currentToken = 0

  const setPaused = (next: boolean) => {
    if (disposed) return
    onPausedChange(next)
  }

  const sync = () => {
    if (disposed) return
    const el = getElement()
    setPaused(el ? Boolean(el.paused) : true)
  }

  const play = async (): Promise<boolean> => {
    if (disposed) return false
    const el = getElement()
    if (!el) {
      setPaused(true)
      return false
    }

    const token = ++currentToken

    try {
      await Promise.resolve(el.play())
    }
    catch (error) {
      if (disposed || token !== currentToken || getElement() !== el) {
        return false
      }
      setPaused(true)
      if (!isAbortPlaybackError(error) && !isNotAllowedPlaybackError(error)) {
        onPlaybackError?.(error)
      }
      return false
    }

    if (disposed || token !== currentToken || getElement() !== el) {
      if (!disposed) sync()
      return false
    }

    const nextPaused = Boolean(el.paused)
    setPaused(nextPaused)
    if (!nextPaused) {
      onPlaySuccess?.()
      return true
    }
    return false
  }

  const pause = (): boolean => {
    if (disposed) return false
    const el = getElement()
    currentToken += 1
    if (!el) {
      setPaused(true)
      return false
    }

    el.pause()
    setPaused(true)
    onPauseSuccess?.()
    return true
  }

  const toggle = (): Promise<boolean> => {
    if (disposed) return Promise.resolve(false)
    const el = getElement()
    if (!el) {
      setPaused(true)
      return Promise.resolve(false)
    }

    if (el.paused) return play()
    pause()
    return Promise.resolve(false)
  }

  const onPlay = () => {
    if (disposed) return
    const el = getElement()
    setPaused(el ? Boolean(el.paused) : false)
  }

  const onPause = () => {
    if (disposed) return
    const el = getElement()
    setPaused(el ? Boolean(el.paused) : true)
  }

  const reset = () => {
    if (disposed) return
    currentToken += 1
    setPaused(true)
  }

  const dispose = () => {
    disposed = true
    currentToken += 1
  }

  return {
    play,
    pause,
    toggle,
    onPlay,
    onPause,
    sync,
    reset,
    dispose,
  }
}
