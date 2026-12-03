import { useQuery } from '@tanstack/react-query'
import { useRef } from 'react'
import { Dropzone } from '@/components/analyze/Dropzone'
import { ReportPanel } from '@/components/analyze/ReportPanel'
import { XrayViewer } from '@/components/analyze/XrayViewer'
import { useAnalysis } from '@/hooks/useAnalysis'
import { IMAGE_ACCEPT } from '@/lib/imageFile'
import { healthQuery } from '@/lib/queries'

export function AnalyzePage() {
  const analysis = useAnalysis()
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
        results={analysis.results}
        activeIndex={analysis.activeIndex}
        heatmap={analysis.heatmap}
        onToggleHeatmap={analysis.toggleHeatmap}
        canDownload={analysis.canDownload}
        onDownload={analysis.download}
        exportError={analysis.exportError}
        loading={analysis.isLoading && analysis.pendingKind === 'report'}
        isSample={analysis.isSample}
        canDownloadPdf={analysis.canDownloadPdf}
        pdfBusy={analysis.pdfBusy}
        onDownloadPdf={analysis.downloadPdf}
        onNewImage={analysis.newImage}
        onReplaceFile={analysis.selectFile}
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

      <ReportPanel analysis={analysis} onReplaceImage={openFilePicker} />
    </div>
  )
}
