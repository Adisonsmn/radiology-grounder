import { useQuery } from '@tanstack/react-query'
import { useRef } from 'react'
import { Dropzone } from '@/components/analyze/Dropzone'
import { ReportPanel } from '@/components/analyze/ReportPanel'
import { XrayViewer } from '@/components/analyze/XrayViewer'
import { PracticeViewerLayer } from '@/components/practice/PracticeViewerLayer'
import { useAnalysis } from '@/hooks/useAnalysis'
import { usePractice } from '@/hooks/usePractice'
import { IMAGE_ACCEPT } from '@/lib/imageFile'
import { PRACTICE_ATTRIBUTION, PRACTICE_DRAW_HINT, PRACTICE_REVIEW_HINT } from '@/lib/practice'
import { healthQuery } from '@/lib/queries'

export function AnalyzePage() {
  const analysis = useAnalysis()
  const practice = usePractice(analysis)
  // "Coba sendiri" before and after "Periksa": no model boxes, heatmap or exports in the viewer.
  const hideModel = practice.hiding || practice.reviewing
  // PadChest-GR attribution once: the practice panel shows it while practicing, else the status bar.
  const caseImage = analysis.isCaseImage || analysis.practiceCaseId !== null
  const panelCredit = practice.enabled && (analysis.mode === 'results' ? hideModel : analysis.isCaseImage)
  // Ask early: starts a sleeping server while the user picks an image, and tells the loading hint
  // whether inference runs on GPU or CPU.
  useQuery(healthQuery)
  const fileInput = useRef<HTMLInputElement>(null)
  const openFilePicker = () => fileInput.current?.click()

  return (
    <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
      <h1 className="sr-only">Analisis rontgen dada</h1>

      {/* Single hidden input shared by the dropzone and "Ganti gambar". The file stays in memory. */}
      <input
        ref={fileInput}
        type="file"
        accept={IMAGE_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) analysis.selectFile(file)
          e.target.value = '' // allow picking the same file again
        }}
      />

      <XrayViewer
        fileName={analysis.file?.name ?? null}
        imageSrc={analysis.imageSrc}
        imageSize={analysis.imageSize}
        isDicom={analysis.isDicom}
        onImageLoaded={analysis.onImageLoaded}
        results={hideModel ? [] : analysis.results}
        activeIndex={hideModel ? null : analysis.activeIndex}
        heatmap={analysis.heatmap && !hideModel}
        onToggleHeatmap={analysis.toggleHeatmap}
        canDownload={analysis.canDownload && !hideModel}
        onDownload={analysis.download}
        exportError={analysis.exportError}
        // While practicing the user draws during inference: no overlay over the image.
        loading={analysis.isLoading && analysis.pendingKind === 'report' && !practice.active}
        isSample={analysis.isSample}
        canDownloadPdf={analysis.canDownloadPdf && !hideModel}
        pdfBusy={analysis.pdfBusy}
        onDownloadPdf={analysis.downloadPdf}
        onNewImage={analysis.newImage}
        onReplaceFile={analysis.selectFile}
        practiceLayer={practice.active ? <PracticeViewerLayer practice={practice} analysis={analysis} /> : null}
        drawing={practice.canDraw && practice.activeIndex !== null ? { panMode: practice.panMode, onTogglePan: practice.togglePan } : null}
        credit={caseImage && !panelCredit ? <span>{PRACTICE_ATTRIBUTION}</span> : null}
        hint={practice.hiding ? PRACTICE_DRAW_HINT : practice.reviewing ? PRACTICE_REVIEW_HINT : undefined}
        emptyState={
          <Dropzone
            onFile={analysis.selectFile}
            onBrowse={openFilePicker}
            error={analysis.fileError}
            sampleAvailable={analysis.sampleAvailable}
            onSample={analysis.loadSample}
            focusOnMount={analysis.focusUpload}
          />
        }
      />

      <ReportPanel analysis={analysis} onReplaceImage={openFilePicker} practice={practice} />
    </div>
  )
}
