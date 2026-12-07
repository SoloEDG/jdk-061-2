import type { LayerResult, Verdict } from '../model/types'
import { verdictColor, verdictOrder } from '../model/types'
import { boxBlur } from '../lib/blur'

export type ViewId = 'transmission' | 'reflection' | 'surface' | 'composed' | 'validation' | 'ambiguity'

function clampRatio(value: number) {
  return Math.min(1.35, Math.max(0.72, Number.isFinite(value) ? value : 1))
}

export type Rgba = Readonly<{ width: number; height: number; pixels: Uint8ClampedArray<ArrayBuffer>; key: string }>

export type MapOptions = Readonly<{
  /** Dim pixels where only the two-layer total is determined. */
  markIndeterminate: boolean
}>

export const defaultMapOptions: MapOptions = { markIndeterminate: true }

const exposureCap = 8

/** 99th-percentile luma of a layer, used as its display white point. */
function whitePoint(luma: Float32Array, floor: number) {
  const samples: number[] = []
  for (let i = 0; i < luma.length; i += 11) samples.push(luma[i])
  samples.sort((a, b) => a - b)
  const high = samples[Math.floor(samples.length * 0.99)] ?? floor
  return Math.max(floor, high)
}

function toLevel(linear: number, exposure: number) {
  const value = Math.max(0, Math.min(1, linear * exposure))
  const encoded = value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055
  return Math.round(encoded * 255)
}

/**
 * Renders one layer at its own white point. Chroma is taken from each pixel but its
 * ratios are blurred first: brightness edges stay crisp, while per-channel noise that
 * would otherwise show as coloured speckle averages out. A faint layer therefore
 * reads as a dim neutral image rather than a rainbow.
 */
function layerMap(plane: Float32Array, luma: Float32Array, width: number, height: number,
  exposure: number, key: string, dimMask: Uint8Array | null, cap = exposureCap) {
  const n = width * height
  const ratioR = new Float32Array(n)
  const ratioG = new Float32Array(n)
  const ratioB = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const l = luma[i]
    if (l > 1e-4) {
      ratioR[i] = plane[i * 3] / l
      ratioG[i] = plane[i * 3 + 1] / l
      ratioB[i] = plane[i * 3 + 2] / l
    } else {
      ratioR[i] = 1
      ratioG[i] = 1
      ratioB[i] = 1
    }
  }
  const blurR = boxBlur(ratioR, width, height, 3)
  const blurG = boxBlur(ratioG, width, height, 3)
  const blurB = boxBlur(ratioB, width, height, 3)
  const pixels = new Uint8ClampedArray(n * 4)
  const gain = Math.min(cap, exposure)
  for (let i = 0; i < n; i++) {
    const undetermined = dimMask ? dimMask[i] : 0
    // Where only the total is known, show this layer neutral. The brightness itself
    // still carries the well-solved signal (the sum); only the colour split between
    // the layers is unknown, so we do not paint a colour we have not established.
    const r = undetermined ? 1 : clampRatio(blurR[i])
    const gg = undetermined ? 1 : clampRatio(blurG[i])
    const b = undetermined ? 1 : clampRatio(blurB[i])
    const value = luma[i] * gain * (undetermined ? 0.85 : 1)
    pixels[i * 4] = toLevel(Math.max(0, value * r), 1)
    pixels[i * 4 + 1] = toLevel(Math.max(0, value * gg), 1)
    pixels[i * 4 + 2] = toLevel(Math.max(0, value * b), 1)
    pixels[i * 4 + 3] = luma[i] > 0 || (plane[i * 3] + plane[i * 3 + 1] + plane[i * 3 + 2]) > 0 ? 255 : 0
  }
  return { width, height, pixels, key }
}

export function mapFor(result: LayerResult, view: ViewId, options: MapOptions = defaultMapOptions): Rgba {
  const key = `${result.key}:${view}:${options.markIndeterminate ? 1 : 0}`
  const dim = options.markIndeterminate ? indeterminateMask(result) : null
  switch (view) {
    case 'transmission':
      return layerMap(result.transmission, result.transmissionLuma, result.width, result.height,
        exposureFor(result.transmissionLuma, 0.35), key, dim, 6)
    case 'reflection':
      return layerMap(result.reflection, result.reflectionLuma, result.width, result.height,
        exposureFor(result.reflectionLuma, 0.06), key, dim, 4)
    case 'surface':
      return layerMap(result.surface, result.surfaceLuma, result.width, result.height,
        exposureFor(result.surfaceLuma, 0.05), key, dim, 4)
    case 'composed':
      return layerMap(sumLayers(result), composedLuma(result), result.width, result.height,
        exposureFor(result.transmissionLuma, 0.35), key, null)
    case 'validation': return validationMap(result, key)
    default: return ambiguityMap(result, key)
  }
}

/**
 * Auto exposure: brighten to the layer's own 99th percentile, but never lift a faint
 * layer beyond `exposureCap` so that noise is not presented as signal.
 */
function exposureFor(luma: Float32Array, floor: number) {
  const white = whitePoint(luma, floor)
  return Math.min(exposureCap, 0.92 / white)
}

/** Pixels where the split is not pinned down: verdict sum-only / unexplainable. */
function indeterminateMask(result: LayerResult) {
  const mask = new Uint8Array(result.width * result.height)
  for (let i = 0; i < mask.length; i++) {
    const code = result.verdict[i]
    mask[i] = code === 1 || code === 3 ? 1 : 0
  }
  return mask
}

function sumLayers(result: LayerResult) {
  const n = result.width * result.height
  const out = new Float32Array(n * 3)
  for (let i = 0; i < n * 3; i++) out[i] = result.transmission[i] + result.reflection[i] + result.surface[i]
  return out
}

function composedLuma(result: LayerResult) {
  const n = result.width * result.height
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) out[i] = result.transmissionLuma[i] + result.reflectionLuma[i] + result.surfaceLuma[i]
  return out
}

/**
 * Held-out check: green where both brightness and edges fall inside the noise
 * tolerance, amber when brightness agrees but edges disagree, red when brightness
 * already disagrees, grey where the held-out view had no coverage.
 */
function validationMap(result: LayerResult, key: string): Rgba {
  const { width, height, valPredicted, valBrightness, valEdge } = result
  const exposure = exposureFor(result.transmissionLuma, 0.35)
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const predicted = valPredicted[i]
    if (!Number.isFinite(predicted)) {
      pixels[i * 4] = 70; pixels[i * 4 + 1] = 66; pixels[i * 4 + 2] = 78; pixels[i * 4 + 3] = 255
      continue
    }
    const okBrightness = valBrightness[i] <= result.brightnessTolerance
    const okEdge = valEdge[i] <= result.edgeTolerance
    const base = toLevel(predicted, exposure) / 255
    const tint = okBrightness && okEdge ? [0.42, 0.95, 0.62] : okBrightness ? [0.98, 0.74, 0.28] : [0.95, 0.30, 0.30]
    pixels[i * 4] = Math.round(255 * (base * 0.7 + tint[0] * 0.3))
    pixels[i * 4 + 1] = Math.round(255 * (base * 0.7 + tint[1] * 0.3))
    pixels[i * 4 + 2] = Math.round(255 * (base * 0.7 + tint[2] * 0.3))
    pixels[i * 4 + 3] = 255
  }
  return { width, height, pixels, key }
}

/**
 * Shared ambiguity map: hue is the verdict class, brightness falls off as the local
 * split loses determinacy. It is the one map both layers are read against.
 */
function ambiguityMap(result: LayerResult, key: string): Rgba {
  const { width, height, ambiguity, verdict } = result
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const name = verdictOrder[result.verdict[i]] ?? 'uncovered'
    if (name === 'uncovered') {
      pixels[i * 4] = 60; pixels[i * 4 + 1] = 56; pixels[i * 4 + 2] = 68; pixels[i * 4 + 3] = 255
      continue
    }
    const [r, g, b] = verdictColor[name]
    const dim = 0.32 + 0.68 * Math.min(1, Math.max(0, 1 - ambiguity[i]))
    pixels[i * 4] = Math.round(r * dim)
    pixels[i * 4 + 1] = Math.round(g * dim)
    pixels[i * 4 + 2] = Math.round(b * dim)
    pixels[i * 4 + 3] = 255
  }
  return { width, height, pixels, key }
}

/** Per-class pixel share, for the legend. */
export function verdictShare(result: LayerResult): Record<Verdict, number> {
  const counts: Record<Verdict, number> = { independent: 0, 'sum-only': 0, surface: 0, unexplained: 0, uncovered: 0 }
  for (let i = 0; i < result.verdict.length; i++) counts[verdictOrder[result.verdict[i]] ?? 'uncovered']++
  const total = result.verdict.length || 1
  for (const name of verdictOrder) counts[name] = counts[name] / total
  return counts
}

/** Exposure factor is shown in the footer so the reader knows a map was lifted. */
export function mapExposure(result: LayerResult, view: ViewId) {
  if (view === 'reflection') return exposureFor(result.reflectionLuma, 0.06)
  if (view === 'surface') return exposureFor(result.surfaceLuma, 0.05)
  return exposureFor(result.transmissionLuma, 0.35)
}
