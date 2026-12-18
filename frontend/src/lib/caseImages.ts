/**
 * Case-bank images ("Pakai contoh kasus") kept in memory so a prefetch and the click that follows share one
 * download, even while the prefetch is still running. Only public case-bank images and the bundled sample go
 * through here, never the user's uploads.
 */
const MAX_ENTRIES = 6
const images = new Map<string, Promise<Blob>>()

export function fetchImage(url: string): Promise<Blob> {
  const known = images.get(url)
  if (known) return known
  const request = fetch(url).then((res) => {
    if (!res.ok) throw new Error(String(res.status))
    return res.blob()
  })
  request.catch(() => images.delete(url)) // a failed download is retried on the next click
  images.set(url, request)
  while (images.size > MAX_ENTRIES) images.delete(images.keys().next().value!)
  return request
}

/** Download in the background; errors are ignored (the click retries). */
export function prefetchImage(url: string): void {
  fetchImage(url).catch(() => {})
}

/** File name for a downloaded image: keeps an explicit extension, else takes it from the content type. */
export function imageFileName(name: string, type: string): string {
  if (/\.[a-z0-9]+$/i.test(name)) return name
  return `${name}.${type === 'image/jpeg' ? 'jpg' : 'png'}`
}
