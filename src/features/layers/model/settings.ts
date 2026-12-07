import type { Ranges } from '../model/types'
import { defaultRanges } from '../model/types'

export type Settings = Readonly<{
  anchorView: number
  holdoutView: number
  includeSurface: boolean
  ranges: Ranges
}>

export const defaultSettings: Settings = {
  anchorView: 4,
  holdoutView: 7,
  includeSurface: true,
  ranges: defaultRanges,
}

export const viewNames = ['左上', '中上', '右上', '左中', '中央', '右中', '左下', '中下', '右下'] as const

/** The oblique corner farthest from the array centre; it never takes part in the estimate. */
export function obliqueViews(anchor: number) {
  const corners = [0, 2, 6, 8]
  return corners.filter(index => index !== anchor)
}

/** Keeps shareMin < shareMax and noiseMin < noiseMax as the user drags. */
export function normalizeRanges(ranges: Ranges): Ranges {
  return {
    shareMin: Math.min(0.95, Math.max(0, Math.min(ranges.shareMin, ranges.shareMax - 0.02))),
    shareMax: Math.min(1, Math.max(0.05, Math.max(ranges.shareMin + 0.02, ranges.shareMax))),
    noiseMin: Math.min(60, Math.max(0, Math.min(ranges.noiseMin, ranges.noiseMax - 0.5))),
    noiseMax: Math.min(80, Math.max(0.5, Math.max(ranges.noiseMin + 0.5, ranges.noiseMax))),
  }
}
