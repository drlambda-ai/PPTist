export const triggerBlobDownload = (blob: Blob, filename: string) => {
  // Use an explicit <a download> click without rel="noopener":
  // file-saver's window.open fallback and Chromium's rel="noopener" handling both open a blank tab.
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  setTimeout(() => link.remove(), 100)
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
