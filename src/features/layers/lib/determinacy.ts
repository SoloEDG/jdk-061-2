import type { LayerRole } from '../model/types.ts'
import { sampleLayer } from './stack.ts'
import type { Stack } from './stack.ts'

/**
 * Decides, at one pixel, whether the photographs can actually split the two scene
 * layers rather than only fix their sum.
 *
 * For layer k view i observes L_k(p + c_i·r_k). The share is identifiable when
 * changing it moves the per-view prediction by more than the sensor noise:
 *
 *   d_i = ∂(view_i)/∂share ∝ S(p + c_i·r_S) − T(p + c_i·r_T)
 *
 * A pair whose per-view values track each other (d_i nearly constant) leaves only
 * the sum observable; one whose values differ view to view is separable. The
 * spread of d_i is compared with the noise, so the measure falls to zero on flat
 * areas and rises where an edge sits at a different parallax in each layer.
 */
export type Determinacy = Readonly<{
  /** 0 = only the two-layer total is known, 1 = cleanly separable. */
  value: number
  /** RMS spread of the share sensitivity, in luma units. */
  sensitivity: number
  amplitudes: Readonly<Record<LayerRole, number>>
}>

export function determinacyAt(stack: Stack, planes: Record<LayerRole, Float32Array>,
  rates: Record<LayerRole, number>, views: readonly number[], hasSurface: boolean,
  x: number, y: number, noise: number): Determinacy {
  const scratch = new Float32Array(3)
  const tValues: number[] = []
  const sValues: number[] = []
  let tSum = 0
  let sSum = 0
  let surfaceSum = 0
  for (const view of views) {
    const camera = stack.cameras[view]
    const read = (role: LayerRole) => {
      const rate = rates[role]
      if (!sampleLayer(planes[role], stack.width, stack.height, x + camera.x * rate, y + camera.y * rate, scratch)) return NaN
      return scratch[0] * 0.2126 + scratch[1] * 0.7152 + scratch[2] * 0.0722
    }
    const t = read('transmission')
    const s = read('reflection')
    const g = hasSurface ? read('surface') : 0
    if (Number.isNaN(t) || Number.isNaN(s) || Number.isNaN(g)) continue
    tValues.push(t)
    sValues.push(s)
    tSum += t
    sSum += s
    surfaceSum += g
  }
  const count = tValues.length
  const amplitudes = {
    transmission: count ? tSum / count : 0,
    reflection: count ? sSum / count : 0,
    surface: count ? surfaceSum / count : 0,
  }
  if (count < 5) return { value: 0, sensitivity: 0, amplitudes }
  const total = amplitudes.transmission + amplitudes.reflection
  // With no scene light at all (a dark gap or the frame edge) there is nothing to
  // split; report no determinacy rather than a vacuous 1.
  if (total < Math.max(0.004, noise * 2)) return { value: 0, sensitivity: 0, amplitudes }
  // The split is only meaningful when *both* scene layers carry more than the
  // noise. A reflection buried in the noise floor cannot be assigned a share even
  // where its parallax differs, so the weaker layer gates the result.
  const gateT = Math.min(1, Math.max(0, (amplitudes.transmission - noise * 1.5) / (noise * 8)))
  const gateR = Math.min(1, Math.max(0, (amplitudes.reflection - noise * 1.5) / (noise * 8)))
  // Share sensitivity per view, normalised so it does not scale with brightness.
  let mean = 0
  const sensitivity: number[] = []
  for (let i = 0; i < count; i++) {
    const value = (sValues[i] - tValues[i]) / total
    sensitivity.push(value)
    mean += value
  }
  mean /= count
  let variance = 0
  for (const value of sensitivity) variance += (value - mean) ** 2
  const rms = Math.sqrt(variance / count)
  // Resolved when the share-dependent part of the prediction clearly exceeds noise.
  const floor = Math.max(0.006, noise)
  // Also require the pixel's own scene radiance to be above the noise floor: a
  // nearly black pixel has no meaningful split even if its probes touch structure.
  const localGate = Math.min(1, total / (floor * 4))
  const value = Math.min(1, Math.max(0, (rms - floor * 0.4) / (floor * 6))) * localGate * gateT * gateR
  return { value, sensitivity: rms, amplitudes }
}
