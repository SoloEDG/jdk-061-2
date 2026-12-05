import type { Capture, Point } from '../../../shared/lab'
import { clamp, distanceSq, quantize } from '../../../shared/math'

export const home: Point = { x: 0, y: 0 }

export function viewPosition(point: Point): Point {
  return {
    x: quantize(clamp(point.x, -1, 1), 0.05),
    y: quantize(clamp(point.y, -1, 1), 0.05),
  }
}

export function nearestCamera(views: readonly Capture[], point: Point) {
  return views.reduce((best, view) => distanceSq(view.camera, point) < distanceSq(best.camera, point) ? view : best)
}
