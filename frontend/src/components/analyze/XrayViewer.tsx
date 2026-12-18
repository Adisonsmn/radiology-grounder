import { Hand, ImagePlus, Minus, Plus } from 'lucide-react'
import { useState, type DragEvent, type ReactNode } from 'react'
import { TransformComponent, TransformWrapper, useControls } from 'react-zoom-pan-pinch'
import { BoxOverlay } from '@/components/analyze/BoxOverlay'
import { HeatmapOverlay } from '@/components/analyze/HeatmapOverlay'
import { LoadingOverlay } from '@/components/analyze/LoadingOverlay'
import { SampleCredit } from '@/components/analyze/SampleCredit'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { Size } from '@/hooks/useAnalysis'
import { useElementSize } from '@/hooks/useElementSize'
import type { SentenceResult } from '@/lib/api'
import { formatResolution } from '@/lib/format'
import { SideMarkers } from '@/components/analyze/SideMarkers'
import { cn } from '@/lib/utils'

export interface ViewerHint {
  wide: string
  narrow: string
}

const DEFAULT_HINT: ViewerHint = {
  wide: 'Klik kalimat di panel kanan untuk menyorot areanya.',
  narrow: 'Ketuk kalimat di bawah untuk menyorot areanya.',
}

interface XrayViewerProps {
  fileName: string | null
  imageSrc: string | null
  imageSize: Size | null
  isDicom: boolean
  onImageLoaded: (size: Size) => void
  results: (SentenceResult | undefined)[]
  activeIndex: number | null
  heatmap: boolean
  onToggleHeatmap: () => void
  canDownload: boolean
  onDownload: () => void
  /** "Unduh PDF": enabled only when there are results. */
  canDownloadPdf: boolean
  pdfBusy: boolean
  onDownloadPdf: () => void
  exportError: string | null
  loading: boolean
  /** The bundled sample image is shown: its attribution goes in the status bar. */
  isSample: boolean
  /** "Gambar baru": clear image, report and results. */
  onNewImage: () => void
  /** A file dropped on the viewer while an image is shown: replaces the image, keeps the report. */
  onReplaceFile: (file: File) => void
  /** Shown when there is no image yet (the dropzone). */
  emptyState: ReactNode
  /** "Coba sendiri": layer in the image frame (drawing / revealed boxes), positioned in % of the image. */
  practiceLayer?: ReactNode
  /**
   * Drawing is active: a drag draws instead of panning. "Geser" switches the drag back to panning;
   * wheel and pinch zoom keep working.
   */
  drawing?: { panMode: boolean; onTogglePan: () => void } | null
  /** Extra attribution in the status bar (case-bank image). */
  credit?: ReactNode
  /** Hint in the status bar (wide = side panel, narrow = panel below); default: highlighting areas. */
  hint?: ViewerHint
}

const controlClass =
  'inline-flex h-9 items-center justify-center rounded-lg border border-viewer-control-border text-[13px] text-viewer-text transition-colors hover:bg-viewer-toggle-active/60 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-viewer-link'

function IconButton({ label, onClick, disabled, children }: {
  label: string
  onClick: () => void
  disabled: boolean
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" aria-label={label} onClick={onClick} disabled={disabled} className={cn(controlClass, 'w-9')}>
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/** Lives inside TransformWrapper so it can use the zoom controls. */
function Toolbar(props: {
  label: string
  hasImage: boolean
  hasResults: boolean
  heatmap: boolean
  onToggleHeatmap: () => void
  canDownload: boolean
  onDownload: () => void
  canDownloadPdf: boolean
  pdfBusy: boolean
  onDownloadPdf: () => void
  onNewImage: () => void
  drawing?: XrayViewerProps['drawing']
}) {
  const { zoomIn, zoomOut } = useControls()
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-viewer-border px-4 py-2.5">
      <span className="min-w-0 truncate text-[13px] text-viewer-text-muted" title={props.label}>
        {props.label}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        {props.hasImage && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button type="button" onClick={props.onNewImage} className={cn(controlClass, 'gap-1.5 px-3')}>
                <ImagePlus aria-hidden="true" className="size-4" />
                Gambar baru<span className="sr-only">: hapus gambar, laporan, dan hasil</span>
              </button>
            </TooltipTrigger>
            <TooltipContent>Hapus gambar, laporan, dan hasil</TooltipContent>
          </Tooltip>
        )}
        <button
          type="button"
          aria-pressed={props.heatmap}
          onClick={props.onToggleHeatmap}
          disabled={!props.hasResults}
          className={cn(controlClass, 'px-3.5', props.heatmap && 'border-box-1 bg-viewer-toggle-active')}
        >
          Heatmap
        </button>
        {props.drawing && (
          <button
            type="button"
            aria-pressed={props.drawing.panMode}
            onClick={props.drawing.onTogglePan}
            title="Seret untuk menggeser gambar (bukan menggambar kotak)"
            className={cn(controlClass, 'gap-1.5 px-3', props.drawing.panMode && 'border-box-1 bg-viewer-toggle-active')}
          >
            <Hand aria-hidden="true" className="size-4" />
            Geser
          </button>
        )}
        <IconButton label="Perkecil" onClick={() => zoomOut()} disabled={!props.hasImage}>
          <Minus aria-hidden="true" className="size-4" />
        </IconButton>
        <IconButton label="Perbesar" onClick={() => zoomIn()} disabled={!props.hasImage}>
          <Plus aria-hidden="true" className="size-4" />
        </IconButton>
        <button type="button" onClick={props.onDownload} disabled={!props.canDownload} className={cn(controlClass, 'px-3.5')}>
          Unduh PNG
        </button>
        <button
          type="button"
          onClick={props.onDownloadPdf}
          disabled={!props.canDownloadPdf}
          aria-busy={props.pdfBusy}
          className={cn(controlClass, 'px-3.5')}
        >
          {props.pdfBusy ? 'Membuat PDF…' : 'Unduh PDF'}
        </button>
      </div>
    </div>
  )
}

/** Fit (width, height) inside a box while keeping the aspect ratio. */
function fitInside(content: Size, box: Size): Size {
  if (box.width <= 0 || box.height <= 0) return { width: 0, height: 0 }
  const scale = Math.min(box.width / content.width, box.height / content.height)
  return { width: Math.floor(content.width * scale), height: Math.floor(content.height * scale) }
}

function DicomPlaceholder() {
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden bg-viewer-canvas">
      <div className="absolute top-[8%] left-[14%] h-[80%] w-[72%] rounded-[45%_45%_16%_16%] bg-viewer-placeholder" />
      <div className="absolute top-[8%] left-[46%] h-[80%] w-[8%] rounded bg-viewer-placeholder-strong" />
    </div>
  )
}

export function XrayViewer(props: XrayViewerProps) {
  const { fileName, imageSrc, imageSize, isDicom, results, activeIndex, heatmap, loading } = props
  const [areaRef, area] = useElementSize<HTMLDivElement>()
  const hasImage = fileName !== null
  const hasResults = results.some((r) => r !== undefined)
  // DICOM without a backend preview has no known size until results arrive; assume square.
  const contentSize = imageSize ?? (isDicom ? { width: 1, height: 1 } : null)
  const display = contentSize ? fitInside(contentSize, area) : { width: 0, height: 0 }
  // A DICOM preview is a multi-MB data URL from the backend: don't use it as a React key.
  const viewerKey = imageSrc?.startsWith('data:') ? `${fileName}#preview` : (imageSrc ?? fileName ?? 'empty')

  const label = !fileName
    ? 'Belum ada gambar'
    : imageSize
      ? `${fileName} · ${formatResolution(imageSize.width, imageSize.height)}`
      : fileName

  // Drop a file on the shown image = "Ganti gambar". Without an image the dropzone handles drops itself.
  const [dragging, setDragging] = useState(false)
  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files')
  const dropHandlers = hasImage
    ? {
        onDragEnter: (e: DragEvent) => {
          if (!hasFiles(e)) return
          e.preventDefault()
          setDragging(true)
        },
        onDragOver: (e: DragEvent) => {
          if (!hasFiles(e)) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
        },
        onDragLeave: (e: DragEvent<HTMLElement>) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
        },
        onDrop: (e: DragEvent) => {
          if (!hasFiles(e)) return
          e.preventDefault()
          setDragging(false)
          const file = e.dataTransfer.files[0]
          if (file) props.onReplaceFile(file)
        },
      }
    : {}

  return (
    <section
      aria-label="Penampil rontgen"
      className="flex min-h-[560px] min-w-0 flex-col bg-viewer-bg text-viewer-text lg:min-h-0 lg:flex-1"
      {...dropHandlers}
    >
      {/* Remount per image so zoom resets when the image changes. */}
      <TransformWrapper
        key={viewerKey}
        disabled={!hasImage}
        minScale={1}
        maxScale={8}
        wheel={{ step: 0.2 }}
        doubleClick={{ step: 0.7, disabled: !!props.drawing }}
        panning={{ disabled: !!props.drawing && !props.drawing.panMode }}
      >
        <Toolbar
          label={label}
          hasImage={hasImage}
          hasResults={hasResults}
          heatmap={heatmap}
          onToggleHeatmap={props.onToggleHeatmap}
          canDownload={props.canDownload}
          onDownload={props.onDownload}
          canDownloadPdf={props.canDownloadPdf}
          pdfBusy={props.pdfBusy}
          onDownloadPdf={props.onDownloadPdf}
          onNewImage={props.onNewImage}
          drawing={props.drawing}
        />

        <div className="relative flex min-h-0 flex-1 flex-col">
          {hasImage ? (
            <div ref={areaRef} className="absolute inset-4 sm:inset-7">
              <TransformComponent
                wrapperStyle={{ width: '100%', height: '100%' }}
                contentStyle={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}
              >
                <figure
                  className="relative overflow-visible rounded-md bg-viewer-canvas"
                  style={{ width: display.width, height: display.height }}
                >
                  {imageSrc ? (
                    <img
                      src={imageSrc}
                      alt={`Rontgen dada: ${fileName}`}
                      draggable={false}
                      onLoad={(e) =>
                        props.onImageLoaded({
                          width: e.currentTarget.naturalWidth,
                          height: e.currentTarget.naturalHeight,
                        })
                      }
                      className="absolute inset-0 size-full rounded-md select-none"
                    />
                  ) : (
                    <DicomPlaceholder />
                  )}
                  {contentSize && heatmap && (
                    <HeatmapOverlay results={results} imageSize={contentSize} activeIndex={activeIndex} />
                  )}
                  {contentSize && <BoxOverlay results={results} imageSize={contentSize} activeIndex={activeIndex} />}
                  {props.practiceLayer}
                  <SideMarkers />
                </figure>
              </TransformComponent>
              {!imageSrc && (
                <p className="pointer-events-none absolute bottom-2.5 left-3 text-xs text-viewer-text-muted">
                  Pratinjau DICOM belum tersedia. Kotak tetap ditampilkan pada posisi relatif.
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center p-4 sm:p-7">{props.emptyState}</div>
          )}
          {loading && <LoadingOverlay />}
          {hasImage && dragging && (
            <div
              data-testid="replace-drop-overlay"
              className="pointer-events-none absolute inset-3 z-20 flex flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-viewer-link bg-viewer-overlay text-center"
            >
              <p className="text-[17px] font-semibold text-viewer-text-strong">Lepaskan untuk mengganti gambar</p>
              <p className="text-sm text-viewer-text-secondary">Laporan dipertahankan, hasil lama dihapus.</p>
            </div>
          )}
        </div>
      </TransformWrapper>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-viewer-border px-4 py-2.5 text-xs text-viewer-text-muted">
        {imageSrc && (
          <span>
            <span className="hidden lg:inline">{(props.hint ?? DEFAULT_HINT).wide}</span>
            <span className="lg:hidden">{(props.hint ?? DEFAULT_HINT).narrow}</span>
          </span>
        )}
        <span>Alat bantu edukasi dan riset, bukan alat diagnosis.</span>
        {props.isSample && imageSrc && <SampleCredit />}
        {imageSrc && props.credit}
        {props.exportError && (
          <span role="alert" className="text-danger-border">
            {props.exportError}
          </span>
        )}
      </div>
    </section>
  )
}
