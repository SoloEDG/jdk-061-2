import type { LayerRole } from '../model/types.ts'
import { gradientAt, luminance, sampleLayer, sampleRgb, trimInto } from './stack.ts'
import type { Stack } from './stack.ts'

export type SolveInput = Readonly<{
  stack: Stack
  views: readonly number[]
  rates: Readonly<Record<LayerRole, number>>
  hasSurface: boolean
  iterations?: number
}>

export type SolvedLayers = Readonly<{
  width: number
  height: number
  /** Linear-light RGB layers in the anchor frame. Surface is zero when disabled. */
  layers: Readonly<Record<LayerRole, Float32Array>>
  /** Fitted views that contributed per pixel (transmission parallax as reference). */
  counts: Uint8Array
}>

/**
 * Gauss-Seidel solution of the additive layer model
 *
 *   view_i(u) / gain_i = T(u + c_i·r_T) + S(u + c_i·r_S) + G(u + c_i·r_G)
 *
 * Each layer is updated from every view after subtracting the others at their own
 * parallax. A trimmed mean rejects one occluded or saturated view, and radiance is
 * clamped non-negative. Removing the standing term before splitting keeps paint and
 * specular sheen on the glass from passing as street light.
 */
export function solveLayers(input: SolveInput): SolvedLayers {
  const { stack, views, rates, hasSurface } = input
  const iterations = input.iterations ?? 7
  const { width, height } = stack
  const n = width * height
  const roles: LayerRole[] = hasSurface ? ['transmission', 'reflection', 'surface'] : ['transmission', 'reflection']
  const planes: Record<LayerRole, Float32Array> = {
    transmission: new Float32Array(n * 3),
    reflection: new Float32Array(n * 3),
    surface: new Float32Array(n * 3),
  }
  const counts = new Uint8Array(n)
  const scratch = new Float32Array(3)
  const other = new Float32Array(3)
  const red = new Float32Array(views.length)
  const green = new Float32Array(views.length)
  const blue = new Float32Array(views.length)

  for (let pass = 0; pass < iterations; pass++) {
    for (const role of roles) {
      const target = planes[role]
      const rate = rates[role]
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        let count = 0
        for (const viewIndex of views) {
          const camera = stack.cameras[viewIndex]
          const view = stack.views[viewIndex]
          if (!sampleRgb(view, x - camera.x * rate, y - camera.y * rate, scratch)) continue
          let r = scratch[0]
          let g = scratch[1]
          let b = scratch[2]
          let valid = true
          for (const otherRole of roles) {
            if (otherRole === role) continue
            const otherRate = rates[otherRole]
            const qx = x + camera.x * (otherRate - rate)
            const qy = y + camera.y * (otherRate - rate)
            if (!sampleLayer(planes[otherRole], width, height, qx, qy, other)) { valid = false; break }
            r -= other[0]
            g -= other[1]
            b -= other[2]
          }
          if (!valid) continue
          const gain = stack.gains[viewIndex]
          red[count] = r / gain
          green[count] = g / gain
          blue[count] = b / gain
          count++
        }
        const index = y * width + x
        if (!count) continue
        counts[index] = Math.min(255, count)
        target[index * 3] = clampPositive(trimInto(red, count))
        target[index * 3 + 1] = clampPositive(trimInto(green, count))
        target[index * 3 + 2] = clampPositive(trimInto(blue, count))
      }
    }
  }
  return { width, height, layers: planes, counts }
}

const clampPositive = (value: number) => (Number.isFinite(value) && value > 0 ? Math.min(2, value) : 0)

export type PixelAnalysis = Readonly<{
  transmissionLuma: Float32Array
  reflectionLuma: Float32Array
  surfaceLuma: Float32Array
  textureTransmission: Float32Array
  textureReflection: Float32Array
  textureSurface: Float32Array
  /** Luma the model predicts at the anchor view. */
  predictedAnchor: Float32Array
  /** Luma actually measured at the anchor view. */
  observedAnchor: Float32Array
}>

export function analyseLayers(solved: SolvedLayers, stack: Stack, hasSurface: boolean): PixelAnalysis {
  const { width, height, layers } = solved
  const n = width * height
  const transmissionLuma = lumaPlane(layers.transmission, n)
  const reflectionLuma = lumaPlane(layers.reflection, n)
  const surfaceLuma = hasSurface ? lumaPlane(layers.surface, n) : new Float32Array(n)
  const textureTransmission = textureEnergy(transmissionLuma, width, height)
  const textureReflection = textureEnergy(reflectionLuma, width, height)
  const textureSurface = hasSurface ? textureEnergy(surfaceLuma, width, height) : new Float32Array(n)
  const predictedAnchor = new Float32Array(n)
  for (let i = 0; i < n; i++) predictedAnchor[i] = transmissionLuma[i] + reflectionLuma[i] + surfaceLuma[i]
  const observedAnchor = stack.views[stack.anchor].luma.slice()
  return {
    transmissionLuma, reflectionLuma, surfaceLuma,
    textureTransmission, textureReflection, textureSurface,
    predictedAnchor, observedAnchor,
  }
}

/** 3×3 average of squared luma gradients: "is there structure here". */
export function textureEnergy(luma: Float32Array, width: number, height: number, radius = 1) {
  const energy = new Float32Array(width * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const gx = x > 0 && x < width - 1 ? luma[y * width + x + 1] - luma[y * width + x - 1] : 0
    const gy = y > 0 && y < height - 1 ? luma[(y + 1) * width + x] - luma[(y - 1) * width + x] : 0
    energy[y * width + x] = gx * gx + gy * gy
  }
  if (radius <= 0) return energy
  const out = new Float32Array(width * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let sum = 0
    let count = 0
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      const xx = x + dx
      const yy = y + dy
      if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue
      sum += energy[yy * width + xx]
      count++
    }
    out[y * width + x] = sum / Math.max(1, count)
  }
  return out
}

export function lumaPlane(plane: Float32Array, n: number) {
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) out[i] = luminance(plane[i * 3], plane[i * 3 + 1], plane[i * 3 + 2])
  return out
}

/** Predicted luma of a view from the solved layers, in that view's own pixel grid. */
export function predictView(solved: SolvedLayers, stack: Stack, view: number,
  rates: Readonly<Record<LayerRole, number>>, hasSurface: boolean) {
  const { width, height, layers } = solved
  const camera = stack.cameras[view]
  const out = new Float32Array(width * height).fill(NaN)
  const scratch = new Float32Array(3)
  const roles: LayerRole[] = hasSurface ? ['transmission', 'reflection', 'surface'] : ['transmission', 'reflection']
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let value = 0
    let valid = true
    for (const role of roles) {
      if (!sampleLayer(layers[role], width, height, x + camera.x * rates[role], y + camera.y * rates[role], scratch)) {
        valid = false
        break
      }
      value += luminance(scratch[0], scratch[1], scratch[2])
    }
    if (valid) out[y * width + x] = value / stack.gains[view]
  }
  return out
}

/** Luma gradient magnitude of a scalar plane. */
export function edgesOf(plane: Float32Array, width: number, height: number) {
  const out = new Float32Array(width * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const gx = x > 0 && x < width - 1 ? plane[y * width + x + 1] - plane[y * width + x - 1] : 0
    const gy = y > 0 && y < height - 1 ? plane[(y + 1) * width + x] - plane[(y - 1) * width + x] : 0
    out[y * width + x] = Math.hypot(gx, gy)
  }
  return out
}

export { gradientAt }
