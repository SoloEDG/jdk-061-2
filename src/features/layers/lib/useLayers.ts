import { useEffect, useMemo, useRef, useState } from 'react'
import type { CaptureSet, Point } from '../../../shared/lab.ts'
import type { AnalysisParams, Evidence, LayerResult, Ranges } from '../model/types.ts'
import type { AnalysisWorkerInput, AnalysisWorkerOutput } from '../model/analysis.worker.ts'

export type LayerLab = Readonly<{
  result: LayerResult | null
  busy: boolean
  error: string | null
  evidence: Evidence | null
  evidenceLoading: boolean
  pick: (at: Point) => void
  clearPick: () => void
}>

/**
 * Owns the single analysis worker: it holds the loaded capture set, runs the
 * depth search and layer solve, and answers per-pixel evidence requests from the
 * same cached solve.
 */
export function useLayers(set: CaptureSet | null, params: AnalysisParams, ranges: Ranges): LayerLab {
  const worker = useRef<Worker | null>(null)
  const loaded = useRef<CaptureSet | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const current = useRef('')
  const [result, setResult] = useState<LayerResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [evidence, setEvidence] = useState<Evidence | null>(null)
  const [evidenceLoading, setEvidenceLoading] = useState(false)

  const request = useMemo(() => {
    if (!set) return null
    const key = [set.id, params.anchorView, params.holdoutView, Number(params.includeSurface),
      ranges.shareMin, ranges.shareMax, ranges.noiseMin, ranges.noiseMax].join(':')
    return { key, params, ranges }
  }, [set, params, ranges])

  useEffect(() => {
    const next = new Worker(new URL('../model/analysis.worker.ts', import.meta.url), { type: 'module' })
    worker.current = next
    next.onmessage = (event: MessageEvent<AnalysisWorkerOutput>) => {
      const message = event.data
      if (message.kind === 'result') { setResult(message.result); setBusy(false) }
      else if (message.kind === 'evidence') { setEvidence(message.evidence); setEvidenceLoading(false) }
      else if (message.kind === 'failure') {
        if (message.key === 'evidence') setEvidenceLoading(false)
        else { setError(message.message); setBusy(false) }
      }
    }
    next.onerror = () => { setError('图层分析线程未能启动'); setBusy(false) }
    return () => {
      next.terminate()
      worker.current = null
      loaded.current = null
    }
  }, [])

  useEffect(() => {
    if (!set || !request) return
    const active = worker.current
    if (!active) return
    if (loaded.current !== set) {
      active.postMessage({ kind: 'load', set } as AnalysisWorkerInput)
      loaded.current = set
      current.current = ''
      setResult(null)
      setEvidence(null)
    }
    if (current.current === request.key) return
    setBusy(true)
    setError(null)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      current.current = request.key
      active.postMessage({ kind: 'analyse', key: request.key, params: request.params, ranges: request.ranges } as AnalysisWorkerInput)
    }, 60)
    return () => window.clearTimeout(timer.current)
  }, [set, request])

  return {
    result: result?.key === request?.key ? result : null,
    busy,
    error,
    evidence,
    evidenceLoading,
    pick: (at) => {
      if (!result || !worker.current) return
      setEvidenceLoading(true)
      worker.current.postMessage({ kind: 'evidence', key: result.key, at, holdoutView: result.fit.holdoutView } as AnalysisWorkerInput)
    },
    clearPick: () => { setEvidence(null); setEvidenceLoading(false) },
  }
}
