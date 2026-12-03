import type { SentenceResult } from '@/lib/api'
import { boxColor, heatOpacity, heatRect } from '@/lib/boxes'

interface ExportOptions {
  imageSrc: string
  /** Original image size in pixels (box coordinates use this space). */
  width: number
  height: number
  results: SentenceResult[]
  heatmap: boolean
  fileName: string
}

function cssToken(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image()
  img.src = src
  await img.decode()
  return img
}

/**
 * Render the image with every box (full opacity), number labels and, when enabled,
 * the heatmap at the original resolution, then trigger a PNG download.
 */
export async function exportAnnotatedPng({ imageSrc, width, height, results, heatmap, fileName }: ExportOptions) {
  const img = await loadImage(imageSrc)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context is not available')

  ctx.drawImage(img, 0, 0, width, height)

  const shortSide = Math.min(width, height)
  const lineWidth = Math.max(2, Math.round(shortSide / 400))
  const fontSize = Math.max(12, Math.round(shortSide / 60))
  const labelInk = cssToken('--box-label-ink', '#101316')

  if (heatmap) {
    results.forEach((result, i) => {
      for (const box of result.boxes) {
        const r = heatRect(box)
        ctx.save()
        // Unit circle scaled to the ellipse, matching CSS `radial-gradient(closest-side, ...)`.
        ctx.translate(r.x + r.width / 2, r.y + r.height / 2)
        ctx.scale(r.width / 2, r.height / 2)
        const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
        gradient.addColorStop(0, boxColor(i))
        gradient.addColorStop(1, 'transparent')
        ctx.globalAlpha = heatOpacity(box.score, true)
        ctx.globalCompositeOperation = 'screen'
        ctx.fillStyle = gradient
        ctx.beginPath()
        ctx.arc(0, 0, 1, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
    })
  }

  ctx.font = `700 ${fontSize}px "Noto Sans", sans-serif`
  ctx.textBaseline = 'middle'
  results.forEach((result, i) => {
    const color = boxColor(i)
    const label = String(i + 1)
    for (const box of result.boxes) {
      ctx.strokeStyle = color
      ctx.lineWidth = lineWidth
      ctx.strokeRect(box.x1, box.y1, box.x2 - box.x1, box.y2 - box.y1)

      const padX = Math.round(fontSize * 0.6)
      const labelW = ctx.measureText(label).width + padX * 2
      const labelH = Math.round(fontSize * 1.6)
      // Above the box like the on-screen label; inside it when there is no room on top.
      const labelY = box.y1 - labelH >= 0 ? box.y1 - labelH : box.y1
      ctx.fillStyle = color
      ctx.fillRect(box.x1, labelY, labelW, labelH)
      ctx.fillStyle = labelInk
      ctx.fillText(label, box.x1 + padX, labelY + labelH / 2)
    }
  })

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('PNG encoding failed')
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = `${fileName.replace(/\.[^.]+$/, '')}-grounding.png`
    document.body.append(a)
    a.click()
    a.remove()
  } finally {
    // Revoke after the click has been handled.
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }
}
