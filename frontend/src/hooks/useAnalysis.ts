import { useMutation, useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useObjectUrl } from '@/hooks/useObjectUrl'
import {
  ApiError,
  groundImage,
  isAbortError,
  MAX_SENTENCE_CHARS,
  MAX_SENTENCES,
  type GroundResponse,
  type ImageInfo,
  type SentenceResult,
} from '@/lib/api'
import { exportAnnotatedPng } from '@/lib/exportPng'
import { isDicomFile, validateImageFile } from '@/lib/imageFile'
import { modelInfoQuery } from '@/lib/queries'
import { SAMPLE_IMAGE_URL, SAMPLE_REPORT } from '@/lib/sample'
import { splitSentences } from '@/lib/splitSentences'
import { hasVerifier, pngCaption, shownResults, verifierNote } from '@/lib/verifier'

export interface Size {
  width: number
  height: number
}

interface GroundRequest {
  /** Unique per request (not per retry), used to drop stale responses. */
  id: number
  kind: 'report' | 'phrase'
  file: File
  sentences: string[]
  /** Index of the first card this request fills. */
  offset: number
}

export type CardState = 'pending' | 'unanalyzed' | 'done'

interface AnalysisState {
  file: File | null
  /** The file is the bundled sample image (its credit must be shown). */
  isSample: boolean
  fileError: string | null
  /** Size reported by the <img> element (before any API result arrives). */
  naturalSize: Size | null
  reportText: string
  /** `edit`: textarea is shown. `results`: sentence cards are shown. */
  mode: 'edit' | 'results'
  sentences: string[]
  /** How many of `sentences` came from the analyzed report; the rest are "Cari frasa lain" phrases. */
  reportCount: number
  /** The server's results (E1 + V2 decisions), aligned with `sentences`; undefined while pending or after a failure. */
  results: (SentenceResult | undefined)[]
  imageInfo: ImageInfo | null
  activeIndex: number | null
  heatmap: boolean
  /** "Verifikasi temuan (BioViL)": show the V2 decisions (when the server sends them). On by default. */
  verify: boolean
  status: 'idle' | 'loading' | 'error'
  error: ApiError | null
  lastRequest: GroundRequest | null
  /** Set by "Gambar baru": the upload area takes focus when it appears. */
  focusUpload: boolean
}

type Action =
  | { type: 'reset' }
  | { type: 'fileAccepted'; file: File; sample?: boolean }
  | { type: 'fileRejected'; message: string }
  | { type: 'imageLoaded'; size: Size }
  | { type: 'reportChanged'; text: string }
  | { type: 'requestStarted'; req: GroundRequest }
  | { type: 'requestSucceeded'; req: GroundRequest; data: GroundResponse }
  | { type: 'requestFailed'; req: GroundRequest; error: ApiError }
  | { type: 'editReport' }
  | { type: 'selectSentence'; index: number }
  | { type: 'toggleHeatmap' }
  | { type: 'toggleVerify' }

const initialState: AnalysisState = {
  file: null,
  isSample: false,
  fileError: null,
  naturalSize: null,
  reportText: '',
  mode: 'edit',
  sentences: [],
  reportCount: 0,
  results: [],
  imageInfo: null,
  activeIndex: null,
  heatmap: false,
  verify: true,
  status: 'idle',
  error: null,
  lastRequest: null,
  focusUpload: false,
}

const firstFound = (results: (SentenceResult | undefined)[]) => {
  const i = results.findIndex((r) => r?.found)
  return i === -1 ? null : i
}

function reducer(state: AnalysisState, action: Action): AnalysisState {
  switch (action.type) {
    case 'reset':
      // "Gambar baru": image, report and results are cleared. Only the heatmap/verify preferences stay.
      return { ...initialState, heatmap: state.heatmap, verify: state.verify, focusUpload: true }
    case 'fileAccepted':
      // New image ("Ganti gambar" or a drop on the viewer): previous boxes no longer apply,
      // so results are cleared and the report goes back to edit mode. The report text is kept.
      return {
        ...initialState,
        file: action.file,
        isSample: action.sample ?? false,
        reportText: state.reportText,
        heatmap: state.heatmap,
        verify: state.verify,
      }
    case 'fileRejected':
      return { ...state, fileError: action.message }
    case 'imageLoaded':
      return { ...state, naturalSize: action.size }
    case 'reportChanged':
      return { ...state, reportText: action.text }
    case 'requestStarted': {
      const { req } = action
      const isRetry = state.lastRequest?.id === req.id
      if (req.kind === 'report') {
        return {
          ...state,
          fileError: null,
          mode: 'results',
          sentences: req.sentences,
          reportCount: req.sentences.length,
          results: [],
          activeIndex: null,
          status: 'loading',
          error: null,
          lastRequest: req,
        }
      }
      // Phrase: append a pending card (a retry reuses the card it already added).
      const sentences = isRetry ? state.sentences : [...state.sentences.slice(0, req.offset), ...req.sentences]
      return {
        ...state,
        sentences,
        results: state.results.slice(0, req.offset),
        status: 'loading',
        error: null,
        lastRequest: req,
      }
    }
    case 'requestSucceeded': {
      const { req, data } = action
      if (state.lastRequest?.id !== req.id) return state // stale response
      const results = [...state.results.slice(0, req.offset), ...data.results]
      const shown = shownResults(results, state.verify)
      const newIndex = req.offset
      const activeIndex =
        req.kind === 'report'
          ? firstFound(shown)
          : shown[newIndex]?.found
            ? newIndex
            : state.activeIndex
      return { ...state, results, imageInfo: data.image, activeIndex, status: 'idle', error: null }
    }
    case 'requestFailed':
      if (state.lastRequest?.id !== action.req.id) return state
      return { ...state, status: 'error', error: action.error }
    case 'editReport':
      return {
        ...state,
        mode: 'edit',
        sentences: [],
        reportCount: 0,
        results: [],
        activeIndex: null,
        status: 'idle',
        error: null,
        lastRequest: null,
      }
    case 'selectSentence':
      return { ...state, activeIndex: action.index }
    case 'toggleHeatmap':
      return { ...state, heatmap: !state.heatmap }
    case 'toggleVerify': {
      // Only the displayed decision changes (no request). A selected sentence that is no longer found
      // has no box to highlight: select the first found one instead.
      const verify = !state.verify
      const shown = shownResults(state.results, verify)
      const keep = state.activeIndex !== null && shown[state.activeIndex]?.found
      return { ...state, verify, activeIndex: keep ? state.activeIndex : firstFound(shown) }
    }
  }
}

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  // e.g. a Zod error when the response does not match the contract.
  return new ApiError('Respons server tidak sesuai format yang diharapkan.', 0, 'http')
}

/** Validation message for the textarea content, or null when it can be submitted. */
function reportProblem(sentences: string[]): string | null {
  if (sentences.length === 0) return 'Tempel minimal satu kalimat laporan.'
  if (sentences.length > MAX_SENTENCES) return `Jumlah kalimat maksimal ${MAX_SENTENCES}.`
  if (sentences.some((s) => s.length > MAX_SENTENCE_CHARS)) {
    return `Setiap kalimat maksimal ${MAX_SENTENCE_CHARS} karakter.`
  }
  return null
}

/** All state and actions of the Analyze page. */
export function useAnalysis() {
  const [state, dispatch] = useReducer(reducer, initialState)
  const nextId = useRef(1)
  const [exportError, setExportError] = useState<string | null>(null)
  const [pdfBusy, setPdfBusy] = useState(false)
  // Loaded with the page (cached), so "Unduh PDF" makes no API request: model + thresholds for the header.
  const { data: modelInfo } = useQuery(modelInfoQuery)
  // The request in flight. Aborted when the image is replaced or cleared, so the old image's
  // inference stops and its result can never land on the new image.
  const inFlight = useRef<AbortController | null>(null)

  const abortPending = useCallback(() => {
    inFlight.current?.abort()
    inFlight.current = null
  }, [])
  useEffect(() => abortPending, [abortPending]) // leaving the page cancels too

  const mutation = useMutation({
    mutationFn: (req: GroundRequest) => {
      inFlight.current?.abort()
      const controller = new AbortController()
      inFlight.current = controller
      return groundImage(req.file, req.sentences, controller.signal)
    },
    onMutate: (req) => dispatch({ type: 'requestStarted', req }),
    onSuccess: (data, req) => dispatch({ type: 'requestSucceeded', req, data }),
    onError: (error, req) => {
      if (isAbortError(error)) return // cancelled on purpose: the state was already reset
      dispatch({ type: 'requestFailed', req, error: toApiError(error) })
    },
  })

  const isDicom = state.file ? isDicomFile(state.file) : false
  // DICOM cannot be shown by the browser; use the backend preview when it sends one.
  const objectUrl = useObjectUrl(state.file && !isDicom ? state.file : null)
  const imageSrc = state.imageInfo?.preview_url ?? objectUrl
  const imageSize: Size | null = state.imageInfo ?? state.naturalSize

  const draftSentences = useMemo(() => splitSentences(state.reportText), [state.reportText])
  const isLoading = state.status === 'loading'
  const hasAnswers = state.results.some((r) => r !== undefined)
  // What the cards, viewer and exports show: E1, or V2 where the checkbox is on and the server sent it.
  const results = useMemo(() => shownResults(state.results, state.verify), [state.results, state.verify])
  const verifierAvailable = hasVerifier(state.results)

  /** First image, "Ganti gambar" and drops on the viewer. Keeps the report; an invalid file changes nothing. */
  const selectFile = useCallback(
    (file: File) => {
      const problem = validateImageFile(file)
      if (problem) {
        dispatch({ type: 'fileRejected', message: problem })
        return
      }
      abortPending()
      dispatch({ type: 'fileAccepted', file })
    },
    [abortPending],
  )

  /** "Gambar baru": back to the empty page without a reload. No confirmation, results are simply dropped. */
  const newImage = useCallback(() => {
    abortPending()
    setExportError(null)
    dispatch({ type: 'reset' })
  }, [abortPending])

  /** "Coba contoh": load the bundled sample image and fill in the sample report. */
  const loadSample = useCallback(async () => {
    if (!SAMPLE_IMAGE_URL) return
    try {
      const res = await fetch(SAMPLE_IMAGE_URL)
      if (!res.ok) throw new Error(String(res.status))
      const blob = await res.blob()
      const name = SAMPLE_IMAGE_URL.split('/').pop() || 'contoh.png'
      abortPending()
      dispatch({ type: 'fileAccepted', file: new File([blob], name, { type: blob.type || 'image/png' }), sample: true })
      dispatch({ type: 'reportChanged', text: SAMPLE_REPORT })
    } catch {
      dispatch({ type: 'fileRejected', message: 'Gambar contoh tidak dapat dimuat.' })
    }
  }, [abortPending])

  const send = (kind: GroundRequest['kind'], sentences: string[], offset: number) => {
    if (!state.file || isLoading) return
    mutation.mutate({ id: nextId.current++, kind, file: state.file, sentences, offset })
  }

  const analyze = () => {
    if (reportProblem(draftSentences)) return
    send('report', draftSentences, 0)
  }

  const searchPhrase = (phrase: string) => {
    const text = phrase.replace(/\s+/g, ' ').trim()
    if (!text || text.length > MAX_SENTENCE_CHARS || state.mode !== 'results') return
    // Drop cards left unanalyzed by an earlier failed phrase before adding the new one.
    const answered = state.results.length
    send('phrase', [text], answered)
  }

  const retry = () => {
    if (state.lastRequest && !isLoading) mutation.mutate(state.lastRequest)
  }

  const download = async () => {
    if (!imageSrc || !imageSize) return
    setExportError(null)
    try {
      await exportAnnotatedPng({
        imageSrc,
        width: imageSize.width,
        height: imageSize.height,
        // Keep the card index (= color and label) of every result.
        results,
        heatmap: state.heatmap,
        fileName: state.file?.name ?? 'rontgen.png',
        caption: pngCaption(modelInfo, verifierAvailable, state.verify),
      })
    } catch {
      setExportError('Gambar tidak dapat diunduh.')
    }
  }

  /** PDF report built in the browser; jsPDF + fonts are loaded on the first click (lazy chunk). */
  const downloadPdf = async () => {
    if (pdfBusy || !hasAnswers || isLoading) return
    setExportError(null)
    setPdfBusy(true)
    try {
      const { exportPdfReport } = await import('@/lib/exportPdf')
      await exportPdfReport({
        imageSrc,
        width: imageSize?.width ?? 0,
        height: imageSize?.height ?? 0,
        sentences: state.sentences,
        results: state.results,
        verify: state.verify,
        reportCount: state.reportCount,
        heatmap: state.heatmap,
        isSample: state.isSample,
        modelInfo,
      })
    } catch {
      setExportError('PDF tidak dapat dibuat.')
    } finally {
      setPdfBusy(false)
    }
  }

  const cardState = (index: number): CardState => {
    if (state.results[index]) return 'done'
    return isLoading ? 'pending' : 'unanalyzed'
  }

  return {
    // image
    file: state.file,
    fileError: state.fileError,
    isDicom,
    imageSrc,
    imageSize,
    onImageLoaded: (size: Size) => dispatch({ type: 'imageLoaded', size }),
    selectFile,
    newImage,
    focusUpload: state.focusUpload,
    isSample: state.isSample,
    sampleAvailable: SAMPLE_IMAGE_URL !== null,
    loadSample,
    // report
    reportText: state.reportText,
    setReportText: (text: string) => dispatch({ type: 'reportChanged', text }),
    draftSentences,
    reportProblem: state.file ? reportProblem(draftSentences) : 'Unggah gambar rontgen terlebih dahulu.',
    analyze,
    editReport: () => dispatch({ type: 'editReport' }),
    // results
    mode: state.mode,
    sentences: state.sentences,
    results,
    cardState,
    verifierAvailable,
    verify: state.verify,
    toggleVerify: () => dispatch({ type: 'toggleVerify' }),
    /** Card note while verification is on ("kecocokan v", "ditolak verifier"). */
    verifierNote: (index: number) => verifierNote(state.results[index], state.verify),
    activeIndex: state.activeIndex,
    selectSentence: (index: number) => dispatch({ type: 'selectSentence', index }),
    searchPhrase,
    pendingKind: isLoading ? (state.lastRequest?.kind ?? null) : null,
    // request status
    isLoading,
    error: state.status === 'error' ? state.error : null,
    retry,
    // viewer
    heatmap: state.heatmap,
    toggleHeatmap: () => dispatch({ type: 'toggleHeatmap' }),
    canDownload: !!imageSrc && !!imageSize && hasAnswers && !isLoading,
    download,
    canDownloadPdf: hasAnswers && !isLoading && !pdfBusy,
    pdfBusy,
    downloadPdf,
    exportError,
  }
}

export type Analysis = ReturnType<typeof useAnalysis>
