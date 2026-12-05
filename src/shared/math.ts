import type { Point } from './lab'

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

export const distanceSq = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2

export function quantize(value: number, step: number) {
  return Number((Math.round(value / step) * step).toFixed(4))
}
