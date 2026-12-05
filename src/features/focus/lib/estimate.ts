import type { Capture, CaptureSet, FocusPick, Point } from '../../../shared/lab'
import { focusPlane, planeRange } from '../model/plane'

const patch = [-4, -2, 0, 2, 4]

function luma(frame: Capture, x: number, y: number) {
  const col = Math.round(x)
  const row = Math.round(y)
  if (col < 0 || row < 0 || col >= frame.width || row >= frame.height) return undefined
  const i = (row * frame.width + col) * 4
  const p = frame.pixels
  if (p[i + 3] < 128) return undefined
  return (p[i] * 0.21 + p[i + 1] * 0.72 + p[i + 2] * 0.07) / 255
}

function patchCost(a: Capture, b: Capture, at: Point, view: Point, plane: number) {
  const dx = (view.x - a.camera.x) * plane
  const dy = (view.y - a.camera.y) * plane
  const ex = (view.x - b.camera.x) * plane
  const ey = (view.y - b.camera.y) * plane
  let count = 0
  let sum = 0
  let square = 0
  let error = 0
  for (const y of patch) for (const x of patch) {
    const left = luma(a, at.x + dx + x, at.y + dy + y)
    const right = luma(b, at.x + ex + x, at.y + ey + y)
    if (left === undefined || right === undefined) continue
    count++
    sum += left
    square += left * left
    error += Math.abs(left - right)
  }
  if (count < 16) return undefined
  return { error: error / count, texture: Math.sqrt(Math.max(0, square / count - (sum / count) ** 2)) }
}

export function pickFocus(set: CaptureSet, anchor: Capture, at: Point, view: Point): FocusPick {
  const scored = []
  for (let plane = planeRange.min; plane <= planeRange.max; plane++) {
    const values = set.views.filter(frame => frame !== anchor)
      .map(frame => patchCost(anchor, frame, at, view, plane))
      .filter((value): value is NonNullable<typeof value> => value !== undefined)
      .sort((a, b) => a.error - b.error)
    if (values.length < 5) continue
    const supported = values.slice(0, Math.ceil(values.length * 0.75))
    const cost = supported.reduce((sum, item) => sum + item.error, 0) / supported.length
    scored.push({ plane, cost, texture: supported[0].texture })
  }
  scored.sort((a, b) => a.cost - b.cost)
  const first = scored[0]
  if (!first) return { at, plane: 0, confidence: 0 }
  const alternative = scored.find(candidate => Math.abs(candidate.plane - first.plane) >= 4)
  const confidence = alternative
    ? Math.min(1, first.texture / 0.03) * Math.max(0, 1 - first.cost / Math.max(0.01, alternative.cost))
    : 0
  return { at, plane: focusPlane(first.plane), confidence }
}
