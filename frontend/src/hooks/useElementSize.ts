import { useCallback, useState } from 'react'

export interface ElementSize {
  width: number
  height: number
}

/** Content-box size of an element, kept up to date with ResizeObserver. Use the returned callback ref. */
export function useElementSize<T extends HTMLElement>() {
  const [size, setSize] = useState<ElementSize>({ width: 0, height: 0 })

  const ref = useCallback((node: T | null) => {
    if (!node) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }))
    })
    observer.observe(node)
    // React 19 runs the returned cleanup when the ref detaches.
    return () => observer.disconnect()
  }, [])

  return [ref, size] as const
}
