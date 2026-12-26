/**
 * Bound `document.fonts.ready` so slow or blocked font CDNs cannot keep
 * deck initialization or overflow measurement stuck in a busy state.
 */
export const waitForFontsReady = async (
  fonts?: { ready?: Promise<unknown> } | null,
  timeoutMs = 2000,
): Promise<void> => {
  if (!fonts?.ready) return
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      Promise.resolve(fonts.ready).then(() => undefined, () => undefined),
      new Promise<void>(resolve => {
        timer = setTimeout(resolve, timeoutMs)
      }),
    ])
  }
  finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}
