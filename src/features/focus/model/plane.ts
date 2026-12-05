import { clamp, quantize } from '../../../shared/math'

export const planeRange = { min: -16, max: 39 }
export const defaultPlane = 6
export const presets = [
  { name: '远景', value: -8 },
  { name: '中景', value: 6 },
  { name: '近景', value: 28 },
] as const

export function focusPlane(value: number) {
  return quantize(clamp(value, planeRange.min, planeRange.max), 0.25)
}
