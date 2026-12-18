import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchImage, imageFileName, prefetchImage } from '@/lib/caseImages'

afterEach(() => vi.unstubAllGlobals())

function stubFetch(ok = true) {
  const fetchMock = vi.fn(async (url: string) =>
    ok ? new Response(new Blob([url], { type: 'image/jpeg' })) : new Response('x', { status: 503 }),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('case images', () => {
  it('shares one download between a prefetch and the click that follows', async () => {
    const fetchMock = stubFetch()
    prefetchImage('/img/a')
    const blob = await fetchImage('/img/a') // while the prefetch is still running
    expect(await blob.text()).toBe('/img/a')
    await fetchImage('/img/a')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('retries after a failed download', async () => {
    const failing = stubFetch(false)
    await expect(fetchImage('/img/fail')).rejects.toThrow('503')
    expect(failing).toHaveBeenCalledTimes(1)
    const working = stubFetch()
    expect((await fetchImage('/img/fail')).type).toBe('image/jpeg')
    expect(working).toHaveBeenCalledTimes(1)
  })

  it('keeps only a few images in memory', async () => {
    const fetchMock = stubFetch()
    for (let i = 0; i < 8; i++) await fetchImage(`/img/n${i}`)
    await fetchImage('/img/n0') // evicted: downloaded again
    await fetchImage('/img/n7') // still kept
    expect(fetchMock).toHaveBeenCalledTimes(9)
  })

  it('names the file after the content type unless it has an extension', () => {
    expect(imageFileName('case_01', 'image/jpeg')).toBe('case_01.jpg')
    expect(imageFileName('case_01', 'image/png')).toBe('case_01.png')
    expect(imageFileName('cardiomegaly.png', 'image/png')).toBe('cardiomegaly.png')
  })
})
