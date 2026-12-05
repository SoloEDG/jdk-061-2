import type { CaptureSet, Optics } from '../../../shared/lab'
import { clamp, quantize } from '../../../shared/math'

export const defaultAperture = 0.75

export function checkedAperture(value: number) {
  return quantize(clamp(value, 0, 1.6), 0.05)
}

export function opticsKey(collection: CaptureSet, optics: Optics) {
  const { view, plane, aperture } = optics
  return [collection.id, view.x, view.y, plane, aperture].join(':')
}
