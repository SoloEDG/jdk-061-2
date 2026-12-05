import type { CaptureSet } from '../../../shared/lab'
import { integrate } from '../lib/integrate'
import type { WorkerInput, WorkerOutput } from './messages'

let set: CaptureSet | undefined
self.onmessage = (event: MessageEvent<WorkerInput>) => {
  const task = event.data
  if (task.kind === 'load') {
    set = task.set
    return
  }
  try {
    if (!set) throw Error('Capture set unavailable')
    const image = integrate(set, task.optics, task.key)
    const message: WorkerOutput = { kind: 'result', image }
    self.postMessage(message, { transfer: [image.pixels.buffer] })
  } catch {
    const message: WorkerOutput = { kind: 'failure', key: task.key }
    self.postMessage(message)
  }
}
