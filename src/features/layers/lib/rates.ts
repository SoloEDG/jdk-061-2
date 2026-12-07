import type { LayerRole } from '../model/types.ts'
import { gradientAt, luminance, sampleLayer, sampleLuma, sampleRgb, trimInto } from './stack.ts'
import type { Stack } from './stack.ts'

export const rateLimit = 44

export type Texture = readonly { x: number; y: number; weight: number }[]

/** Textured pixels of the anchor view; agreement there means the registration is right. */
export function textureLattice(stack: Stack, spacing = 4): Texture {
  const view = stack.views[stack.anchor]
  const { width, height, luma } = view
  const points: { x: number; y: number; weight: number }[] = []
  const margin = Math.max(12, Math.round(width / 40))
  for (let y = margin; y < height - margin; y += spacing) for (let x = margin; x < width - margin; x += spacing) {
    const gx = luma[y * width + x + 1] - luma[y * width + x - 1]
    const gy = luma[(y + 1) * width + x] - luma[(y - 1) * width + x]
    const weight = gx * gx + gy * gy
    if (weight > 3e-4) points.push({ x, y, weight })
  }
  return points
}

/**
 * Layer planes are stored in the anchor frame. With registration rate r for a layer,
 * view i shows anchor-frame point p at pixel (p − c_i·r). A known layer at its own
 * rate r_k is therefore read at p + c_i·(r_k − r).
 *
 * The app's refocus model treats parallax as one scalar per depth (`offset =
 * (view − camera) × plane` on both axes), so each layer gets a scalar rate and the
 * displacement is (r, r) per unit camera offset.
 */
export type KnownLayer = Readonly<{ plane: Float32Array; rate: number }>

export function scoreRate(stack: Stack, views: readonly number[], rate: number,
  texture: Texture, known: readonly KnownLayer[] = []) {
  const scratch = new Float32Array(3)
  const values = new Float32Array(views.length)
  const rateX = rate
  const rateY = rate
  let variance = 0
  let weight = 0
  for (const point of texture) {
    let count = 0
    for (const index of views) {
      const camera = stack.cameras[index]
      const px = point.x - camera.x * rateX
      const py = point.y - camera.y * rateY
      let value = sampleLuma(stack.views[index], px, py)
      if (Number.isNaN(value)) continue
      for (const layer of known) {
        const qx = point.x + camera.x * (layer.rate - rate)
        const qy = point.y + camera.y * (layer.rate - rate)
        if (!sampleLayer(layer.plane, stack.width, stack.height, qx, qy, scratch)) { value = NaN; break }
        value -= luminance(scratch[0], scratch[1], scratch[2])
      }
      if (Number.isNaN(value)) continue
      values[count++] = value / stack.gains[index]
    }
    if (count < Math.min(6, views.length)) continue
    let mean = 0
    for (let i = 0; i < count; i++) mean += values[i]
    mean /= count
    let square = 0
    for (let i = 0; i < count; i++) square += (values[i] - mean) ** 2
    variance += point.weight * square / count
    weight += point.weight
  }
  return weight > 0 ? variance / weight : Infinity
}

/** 1D scalar-rate search: coarse scan, then zooming refinement. */
export function findRate(score: (rate: number) => number, coarse = 1, range = rateLimit) {
  let best = { rate: 0, score: score(0) }
  for (let rate = -range; rate <= range; rate += coarse) {
    const value = score(rate)
    if (value < best.score) best = { rate, score: value }
  }
  for (let pass = 0; pass < 4; pass++) {
    const stepSize = coarse / 5 ** (pass + 1)
    let current = best
    for (let k = -5; k <= 5; k++) {
      const rate = best.rate + k * stepSize
      if (Math.abs(rate) > range) continue
      const value = score(rate)
      if (value < current.score) current = { rate, score: value }
    }
    best = current
  }
  return best
}

/**
 * Rebuilds one layer in the anchor frame from every fitted view, subtracting the
 * layers already solved. Trimmed averaging keeps a single occluded or saturated
 * view from dominating.
 */
export function alignedLayer(stack: Stack, views: readonly number[], rate: number,
  known: readonly KnownLayer[] = []) {
  const { width, height } = stack
  const plane = new Float32Array(width * height * 3)
  const counts = new Uint8Array(width * height)
  const rgb = new Float32Array(3)
  const other = new Float32Array(3)
  const red = new Float32Array(views.length)
  const green = new Float32Array(views.length)
  const blue = new Float32Array(views.length)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let count = 0
    for (const index of views) {
      const camera = stack.cameras[index]
      const view = stack.views[index]
      const px = x - camera.x * rate
      const py = y - camera.y * rate
      if (!sampleRgb(view, px, py, rgb)) continue
      let valid = true
      for (const layer of known) {
        const qx = x + camera.x * (layer.rate - rate)
        const qy = y + camera.y * (layer.rate - rate)
        if (!sampleLayer(layer.plane, width, height, qx, qy, other)) { valid = false; break }
        rgb[0] -= other[0]
        rgb[1] -= other[1]
        rgb[2] -= other[2]
      }
      if (!valid) continue
      const gain = stack.gains[index]
      red[count] = rgb[0] / gain
      green[count] = rgb[1] / gain
      blue[count] = rgb[2] / gain
      count++
    }
    const index = y * width + x
    if (!count) continue
    counts[index] = Math.min(255, count)
    plane[index * 3] = clampPositive(trimInto(red, count))
    plane[index * 3 + 1] = clampPositive(trimInto(green, count))
    plane[index * 3 + 2] = clampPositive(trimInto(blue, count))
  }
  return { plane, counts }
}

const clampPositive = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0)

export type DepthFound = {
  role: LayerRole
  rate: number
  strength: number
  score: number
  support: number
}

export type PeelResult = Readonly<{
  depths: readonly DepthFound[]
  /** Per-layer aligned RGB plane and parallax rate, in peel order. */
  layers: readonly (KnownLayer & { counts: Uint8Array })[]
  lattice: Texture
  flat: number
}>

/**
 * Sequential peel. The strongest depth class is found first and subtracted, then the
 * next — goods behind the glass, the reflected street, then paint or sheen standing
 * on the glass itself. A final coordinate-descent pass lets each layer be re-fitted
 * against the other two.
 */
export function peelDepths(stack: Stack, views: readonly number[], roles: readonly LayerRole[],
  rounds = 3): PeelResult {
  const lattice = textureLattice(stack)
  const flat = scoreRate(stack, views, 0, lattice)
  const layers: { plane: Float32Array; rate: number; counts: Uint8Array }[] = []
  const depths: DepthFound[] = []
  for (const role of roles) {
    const known = layers.map(item => ({ plane: item.plane, rate: item.rate }))
    const found = findRate(rate => scoreRate(stack, views, rate, lattice, known))
    const aligned = alignedLayer(stack, views, found.rate, known)
    layers.push({ plane: aligned.plane, rate: found.rate, counts: aligned.counts })
    const strength = flat > 0 ? Math.max(0, Math.min(1, 1 - found.score / flat)) : 0
    depths.push({ role, rate: found.rate, strength, score: found.score, support: 0 })
  }
  for (let round = 0; round < rounds; round++) {
    for (let k = 0; k < layers.length; k++) {
      const known = layers.filter((_, m) => m !== k).map(item => ({ plane: item.plane, rate: item.rate }))
      const found = findRate(rate => scoreRate(stack, views, rate, lattice, known))
      const aligned = alignedLayer(stack, views, found.rate, known)
      layers[k] = { plane: aligned.plane, rate: found.rate, counts: aligned.counts }
      depths[k] = { ...depths[k], rate: found.rate, score: found.score, strength: flat > 0 ? Math.max(0, Math.min(1, 1 - found.score / flat)) : 0 }
    }
  }
  for (const depth of depths) depth.support = supports(views, stack, depth.rate, lattice)
  return { depths, layers, lattice, flat }
}

/** How many textured points have real structure at this layer's parallax. */
function supports(views: readonly number[], stack: Stack, rate: number, lattice: Texture) {
  let supported = 0
  for (const point of lattice) {
    let hits = 0
    for (const index of views) {
      const camera = stack.cameras[index]
      if (gradientAt(stack.views[index], point.x - camera.x * rate, point.y - camera.y * rate) > 0.008) hits++
    }
    if (hits >= Math.ceil(views.length * 0.6)) supported++
  }
  return lattice.length ? supported / lattice.length : 0
}
