import { useMutation } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Analysis } from '@/hooks/useAnalysis'
import { ApiError, checkPractice, isAbortError, type PracticeCheckItem, type PracticeCheckResponse } from '@/lib/api'
import { checkItems, isAttempted, type BoxKind, type Drawing, type NormBox } from '@/lib/practice'

/** Practice state of one analysis run: a new analysis, a new image or "Edit laporan" starts empty. */
interface RunState {
  run: number | null
  drawings: Record<number, Drawing>
  /** Sentence being drawn (before "Periksa") or highlighted (after). */
  active: number | null
  selectedBox: number | null
  limitHit: boolean
  result: PracticeCheckResponse | null
  /** After "Periksa": the practice review, or "Lihat analisis biasa". */
  view: 'practice' | 'normal'
}

const fresh = (run: number | null): RunState => ({
  run,
  drawings: {},
  active: null,
  selectedBox: null,
  limitHit: false,
  result: null,
  view: 'practice',
})

const ALL_VISIBLE: Record<BoxKind, boolean> = { user: true, gt: true, model: true }

/**
 * "Coba sendiri" on /analyze. When enabled, /api/ground runs as usual but every model output stays hidden
 * until "Periksa"; the user draws boxes per sentence (or marks "Tidak ada"). The check sends the drawings
 * plus the model decisions back; the server scores them (against the radiologist where it has an answer).
 */
export function usePractice(a: Analysis) {
  const [enabled, setEnabled] = useState(false)
  const [panMode, setPanMode] = useState(false)
  const [visible, setVisible] = useState(ALL_VISIBLE)
  const [stored, setStored] = useState<RunState>(() => fresh(a.reportRun))
  const run = a.reportRun
  const s = stored.run === run ? stored : fresh(run)
  const runRef = useRef(run)
  useEffect(() => {
    runRef.current = run
  }, [run])

  const update = useCallback((forRun: number | null, patch: (cur: RunState) => Partial<RunState>) => {
    setStored((prev) => {
      const cur = prev.run === forRun ? prev : fresh(forRun)
      return { ...cur, ...patch(cur) }
    })
  }, [])

  const inFlight = useRef<AbortController | null>(null)
  useEffect(() => () => inFlight.current?.abort(), [run]) // a new run cancels a pending check

  const mutation = useMutation<PracticeCheckResponse, unknown, { run: number | null; caseId: string | null; items: PracticeCheckItem[] }>({
    mutationFn: ({ caseId, items }) => {
      inFlight.current?.abort()
      const controller = new AbortController()
      inFlight.current = controller
      return checkPractice(caseId, items, controller.signal)
    },
    onSuccess: (data, vars) => {
      if (vars.run !== runRef.current) return // answer for a run that is gone
      // Show one sentence at a time: the first checked one (boxes of several sentences would mix).
      update(vars.run, () => ({ result: data, view: 'practice', active: data.items[0]?.index ?? null, selectedBox: null }))
    },
  })
  const error =
    mutation.error && !isAbortError(mutation.error)
      ? mutation.error instanceof ApiError
        ? mutation.error
        : new ApiError('Respons server tidak sesuai format yang diharapkan.', 0, 'http')
      : null

  const inResults = a.mode === 'results'
  const active = enabled && inResults
  const hiding = active && !s.result
  const reviewing = active && !!s.result && s.view === 'practice'
  const modelReady = a.rawResults.length > 0 && !a.isLoading
  const canDraw = hiding && !!a.imageSrc && !!a.imageSize && !mutation.isPending
  const attempted = a.sentences.some((_, i) => isAttempted(s.drawings[i]))

  const setDrawing = (index: number, d: Drawing) =>
    update(run, (cur) => ({ drawings: { ...cur.drawings, [index]: d }, limitHit: false }))

  return {
    enabled,
    toggleEnabled: () => setEnabled((v) => !v),
    /** Practice is in play for the shown results (hidden phase, review, or "Lihat analisis biasa"). */
    active,
    /** Model output must stay out of the DOM. */
    hiding,
    reviewing,
    /** Checked, but the user switched to the normal analysis view. */
    showingNormal: active && !!s.result && s.view === 'normal',
    canDraw,
    modelReady,
    drawings: s.drawings,
    activeIndex: s.active,
    selectedBox: s.selectedBox,
    limitHit: s.limitHit,
    result: s.result,
    /** Before "Periksa": the sentence to draw. After: the sentence shown; the active one again = all. */
    selectSentence: (index: number) =>
      update(run, (cur) => ({
        active: cur.result && cur.active === index ? null : index,
        selectedBox: null,
        limitHit: false,
      })),
    setBoxes: (index: number, boxes: NormBox[]) => setDrawing(index, { boxes, skipped: false }),
    toggleSkip: (index: number) => {
      const skipped = !s.drawings[index]?.skipped
      update(run, (cur) => ({
        drawings: { ...cur.drawings, [index]: { boxes: [], skipped } },
        selectedBox: null,
        limitHit: false,
      }))
    },
    selectBox: (box: number | null) => update(run, () => ({ selectedBox: box })),
    onLimit: () => update(run, () => ({ limitHit: true })),
    deleteSelected: () => {
      const i = s.active
      if (i === null || s.selectedBox === null) return
      const boxes = (s.drawings[i]?.boxes ?? []).filter((_, j) => j !== s.selectedBox)
      update(run, (cur) => ({ drawings: { ...cur.drawings, [i]: { boxes, skipped: false } }, selectedBox: null, limitHit: false }))
    },
    clearActive: () => {
      const i = s.active
      if (i !== null) setDrawing(i, { boxes: [], skipped: false })
      update(run, () => ({ selectedBox: null }))
    },
    /** "Periksa": active when the model answered and at least one sentence is drawn or skipped. */
    canCheck: hiding && modelReady && attempted && !mutation.isPending,
    checking: mutation.isPending,
    checkError: error,
    check: () => {
      if (!a.imageSize) return
      const items = checkItems(a.sentences, s.drawings, a.rawResults, a.imageSize)
      if (items.length === 0) return
      mutation.mutate({ run, caseId: a.practiceCaseId, items })
    },
    /** "Ulangi": clears the user's boxes and hides the model again. */
    restart: () => {
      inFlight.current?.abort()
      mutation.reset()
      setStored(fresh(run))
    },
    showNormal: () => update(run, () => ({ view: 'normal' })),
    showPractice: () => update(run, () => ({ view: 'practice' })),
    visible,
    toggleLayer: (kind: BoxKind) => setVisible((v) => ({ ...v, [kind]: !v[kind] })),
    panMode,
    togglePan: () => setPanMode((v) => !v),
  }
}

export type Practice = ReturnType<typeof usePractice>
