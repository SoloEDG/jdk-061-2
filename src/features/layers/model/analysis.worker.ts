import type { CaptureSet } from '../../../shared/lab.ts'
import type { AnalysisParams, Evidence, LayerResult, Ranges } from './types.ts'
import { analyse, evidenceFor, loadSet } from '../lib/engine.ts'

export type AnalysisWorkerInput =
  | { kind: 'load'; set: CaptureSet }
  | { kind: 'analyse'; key: string; params: AnalysisParams; ranges: Ranges }
  | { kind: 'evidence'; key: string; at: { x: number; y: number }; holdoutView: number }

export type AnalysisWorkerOutput =
  | { kind: 'result'; result: LayerResult }
  | { kind: 'evidence'; key: string; evidence: Evidence }
  | { kind: 'failure'; key: string; message: string }

self.onmessage = (event: MessageEvent<AnalysisWorkerInput>) => {
  const task = event.data
  try {
    if (task.kind === 'load') { loadSet(task.set); return }
    if (task.kind === 'analyse') {
      const result = analyse(task.key, task.params, task.ranges)
      // Range and holdout changes reuse the cached solve, so the result's typed
      // arrays must never be detached; the structured clone copies them.
      const message: AnalysisWorkerOutput = { kind: 'result', result }
      self.postMessage(message)
      return
    }
    const evidence = evidenceFor(task.at, task.holdoutView)
    self.postMessage({ kind: 'evidence', key: task.key, evidence } satisfies AnalysisWorkerOutput)
  } catch (error) {
    self.postMessage({
      kind: 'failure',
      key: 'key' in task ? task.key : 'load',
      message: error instanceof Error ? error.message : '图层分析失败',
    } satisfies AnalysisWorkerOutput)
  }
}
