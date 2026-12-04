export function upload(
  pathname: string,
  body: Blob,
  options: {
    access: 'public'
    handleUploadUrl: string
    multipart?: boolean
    abortSignal?: AbortSignal
    onUploadProgress?: (e: { loaded: number, total: number, percentage: number }) => void
  },
): Promise<{ url: string }>
