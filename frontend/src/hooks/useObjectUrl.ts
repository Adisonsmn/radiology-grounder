import { useEffect, useState } from 'react'

/**
 * Object URL for a Blob that is revoked when the blob changes or the component unmounts.
 * Created inside the effect (not in render/memo) so StrictMode's mount-unmount-mount
 * cycle never leaves a revoked URL on screen. The URL is stored with its blob so a stale
 * (already revoked) URL is never returned for a newer blob.
 */
export function useObjectUrl(blob: Blob | null): string | null {
  const [entry, setEntry] = useState<{ blob: Blob; url: string } | null>(null)

  useEffect(() => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    // Syncing with an external resource (the browser's object URL registry) is what effects are for.
    // oxlint-disable-next-line react/set-state-in-effect
    setEntry({ blob, url })
    return () => URL.revokeObjectURL(url)
  }, [blob])

  return blob && entry?.blob === blob ? entry.url : null
}
