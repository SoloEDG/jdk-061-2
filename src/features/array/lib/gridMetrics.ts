import { clamp } from '../../../shared/math'

const padding = 10
const extent = 80

export function axisPosition(value: number) {
  return padding + ((value + 1) / 2) * extent
}

export function gridAxis(percent: number) {
  return clamp(((percent * 100 - padding) / extent) * 2 - 1, -1, 1)
}
