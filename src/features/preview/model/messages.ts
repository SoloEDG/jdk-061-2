import type { CaptureSet, Composite, Optics } from '../../../shared/lab'

export type WorkerInput = { kind: 'load'; set: CaptureSet } | { kind: 'render'; optics: Optics; key: string }

export type WorkerOutput = { kind: 'result'; image: Composite } | { kind: 'failure'; key: string }
