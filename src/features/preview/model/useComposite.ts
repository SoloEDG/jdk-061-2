import { useEffect, useMemo, useRef, useState } from 'react'
import type { CaptureSet, Composite, Optics } from '../../../shared/lab'
import type { WorkerInput, WorkerOutput } from './messages'
import { opticsKey } from './settings'

export function useComposite(set: CaptureSet | null, optics: Optics) {
  const worker = useRef<Worker | null>(null)
  const lastSent = useRef<CaptureSet | null>(null)
  const [result, setResult] = useState<Composite | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const request = useMemo(() => set ? { kind: 'render', optics, key: opticsKey(set, optics) } as const : null,
    [set, optics])

  useEffect(() => {
    const next = new Worker(new URL('./lab.worker.ts', import.meta.url), { type: 'module' })
    worker.current = next
    next.onmessage = (event: MessageEvent<WorkerOutput>) => {
      const message = event.data
      if (message.kind === 'result') setResult(message.image)
      else setFailed(message.key)
    }
    next.onerror = () => setFailed('worker')
    return () => {
      next.terminate()
      worker.current = null
      lastSent.current = null
    }
  }, [])

  useEffect(() => {
    if (!set || !request) return
    const active = worker.current
    if (!active) return
    const timer = window.setTimeout(() => {
      if (lastSent.current !== set) {
        const message: WorkerInput = { kind: 'load', set }
        active.postMessage(message)
        lastSent.current = set
      }
      active.postMessage(request)
    }, 45)
    return () => clearTimeout(timer)
  }, [set, request])

  return {
    fresh: request?.key === result?.key ? result : null,
    visible: set && result?.key.startsWith(set.id + ':') ? result : null,
    error: failed === 'worker' || Boolean(request && failed === request.key),
  }
}
