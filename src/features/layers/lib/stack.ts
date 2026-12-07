import type { CaptureSet, Point } from '../../../shared/lab.ts'
import { srgbToLinear } from '../../../shared/color.ts'

export type LinearView = Readonly<{
  width: number
  height: number
  /** Interleaved linear-light RGB, 3 floats per pixel. */
  rgb: Float32Array
  luma: Float32Array
}>

export type Stack = Readonly<{
  width: number
  height: number
  cameras: readonly Point[]
  anchor: number
  gains: readonly number[]
  views: readonly LinearView[]
}>

export const luminance = (r: number, g: number, b: number) => r * 0.2126 + g * 0.7152 + b * 0.0722

export function median(values: readonly number[]) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

/** Converts the 8-bit captures into linear light, one view at a time. */
export function buildStack(set: CaptureSet, anchor: number, scale = 1): Stack {
  const width = Math.max(8, Math.round(set.width * scale))
  const height = Math.max(8, Math.round(set.height * scale))
  const views = set.views.map(frame => {
    const rgb = new Float32Array(width * height * 3)
    const luma = new Float32Array(width * height)
    const n = width * height
    const src = frame.pixels
    const sw = frame.width
    const sh = frame.height
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        // Box-average the source footprint so downsampling does not alias the paint.
        const x0 = Math.floor(x * sw / width)
        const x1 = Math.max(x0 + 1, Math.min(sw, Math.floor((x + 1) * sw / width)))
        const y0 = Math.floor(y * sh / height)
        const y1 = Math.max(y0 + 1, Math.min(sh, Math.floor((y + 1) * sh / height)))
        let r = 0
        let g = 0
        let b = 0
        let weight = 0
        for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
          const i = (yy * sw + xx) * 4
          const alpha = src[i + 3] / 255
          if (alpha <= 0) continue
          r += srgbToLinear[src[i]] * alpha
          g += srgbToLinear[src[i + 1]] * alpha
          b += srgbToLinear[src[i + 2]] * alpha
          weight += alpha
        }
        if (weight <= 0) { continue }
        r /= weight
        g /= weight
        b /= weight
        const index = (y * width + x) * 3
        rgb[index] = r
        rgb[index + 1] = g
        rgb[index + 2] = b
        luma[y * width + x] = luminance(r, g, b)
      }
    }
    return { width, height, rgb, luma }
  })
  const gains = exposureGains(views, anchor)
  return { width, height, cameras: set.views.map(frame => frame.camera), anchor, gains, views }
}

/**
 * Exposure gains are only low-order corrections: median luminance ratio against the
 * anchor view. Specular sheen that changes with viewing angle must survive this,
 * because it is part of what the surface layer explains.
 */
export function exposureGains(views: readonly LinearView[], anchor: number) {
  const view0 = views[0]
  const step = Math.max(2, Math.round(Math.min(view0.width, view0.height) / 120))
  const ratios: number[][] = views.map(() => [])
  const base = views[anchor].luma
  const width = view0.width
  for (let y = step; y < view0.height - step; y += step) for (let x = step; x < width - step; x += step) {
    const value = base[y * width + x]
    if (value < 0.02) continue
    for (const [index, view] of views.entries()) {
      const other = view.luma[y * view.width + x]
      if (other > 0.01) ratios[index].push(other / value)
    }
  }
  const raw = ratios.map(values => values.length ? median(values) : 1)
  const centre = median(raw)
  return raw.map(value => (Number.isFinite(value) && value > 0.25 && value < 4 ? clampGain(centre / value) : 1))
}

const clampGain = (value: number) => Math.min(1.6, Math.max(0.6, value))

/** Bilinear, alpha-aware luma. NaN outside the frame. */
export function sampleLuma(view: LinearView, x: number, y: number) {
  if (!(x >= 0 && y >= 0 && x <= view.width - 1.001 && y <= view.height - 1.001)) return NaN
  const { width, luma } = view
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const nx = Math.min(width - 1, ix + 1)
  const ny = Math.min(view.height - 1, iy + 1)
  const fx = x - ix
  const fy = y - iy
  const a = luma[iy * width + ix]
  const b = luma[iy * width + nx]
  const c = luma[ny * width + ix]
  const d = luma[ny * width + nx]
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}

/** Bilinear RGB into `out` (3 floats). Returns false outside the frame. */
export function sampleRgb(view: LinearView, x: number, y: number, out: Float32Array | number[]) {
  if (!(x >= 0 && y >= 0 && x <= view.width - 1.001 && y <= view.height - 1.001)) return false
  const { width, rgb } = view
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const nx = Math.min(width - 1, ix + 1)
  const ny = Math.min(view.height - 1, iy + 1)
  const fx = x - ix
  const fy = y - iy
  const w00 = (1 - fx) * (1 - fy)
  const w10 = fx * (1 - fy)
  const w01 = (1 - fx) * fy
  const w11 = fx * fy
  const i0 = (iy * width + ix) * 3
  const i1 = (iy * width + nx) * 3
  const i2 = (ny * width + ix) * 3
  const i3 = (ny * width + nx) * 3
  out[0] = rgb[i0] * w00 + rgb[i1] * w10 + rgb[i2] * w01 + rgb[i3] * w11
  out[1] = rgb[i0 + 1] * w00 + rgb[i1 + 1] * w10 + rgb[i2 + 1] * w01 + rgb[i3 + 1] * w11
  out[2] = rgb[i0 + 2] * w00 + rgb[i1 + 2] * w10 + rgb[i2 + 2] * w01 + rgb[i3 + 2] * w11
  return true
}

/** Bilinear RGB of an estimated layer; false when out of frame. */
export function sampleLayer(layer: Float32Array, width: number, height: number, x: number, y: number, out: number[] | Float32Array) {
  if (!(x >= 0 && y >= 0 && x <= width - 1.001 && y <= height - 1.001)) return false
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const nx = Math.min(width - 1, ix + 1)
  const ny = Math.min(height - 1, iy + 1)
  const fx = x - ix
  const fy = y - iy
  const w00 = (1 - fx) * (1 - fy)
  const w10 = fx * (1 - fy)
  const w01 = (1 - fx) * fy
  const w11 = fx * fy
  const i0 = (iy * width + ix) * 3
  const i1 = (iy * width + nx) * 3
  const i2 = (ny * width + ix) * 3
  const i3 = (ny * width + nx) * 3
  out[0] = layer[i0] * w00 + layer[i1] * w10 + layer[i2] * w01 + layer[i3] * w11
  out[1] = layer[i0 + 1] * w00 + layer[i1 + 1] * w10 + layer[i2 + 1] * w01 + layer[i3 + 1] * w11
  out[2] = layer[i0 + 2] * w00 + layer[i1 + 2] * w10 + layer[i2 + 2] * w01 + layer[i3 + 2] * w11
  return true
}

/** Local luma gradient magnitude; zero at the border. */
export function gradientAt(view: LinearView, x: number, y: number) {
  const ix = Math.round(x)
  const iy = Math.round(y)
  if (ix < 1 || iy < 1 || ix >= view.width - 1 || iy >= view.height - 1) return 0
  const gx = view.luma[iy * view.width + ix + 1] - view.luma[iy * view.width + ix - 1]
  const gy = view.luma[(iy + 1) * view.width + ix] - view.luma[(iy - 1) * view.width + ix]
  return Math.hypot(gx, gy)
}

/**
 * Trimmed mean over at most 10 values, written inline to avoid per-pixel
 * allocations. `count` values sit in `values`; the smallest and largest are
 * dropped when there are enough of them.
 */
export function trimInto(values: Float32Array, count: number) {
  if (count <= 0) return NaN
  if (count <= 3) {
    let sum = 0
    for (let i = 0; i < count; i++) sum += values[i]
    return sum / count
  }
  // Insertion sort: the buffers are tiny (<= 9 items).
  for (let i = 1; i < count; i++) {
    const value = values[i]
    let j = i - 1
    while (j >= 0 && values[j] > value) { values[j + 1] = values[j]; j-- }
    values[j + 1] = value
  }
  const cut = count >= 5 ? 1 : 0
  let sum = 0
  for (let i = cut; i < count - cut; i++) sum += values[i]
  return sum / (count - cut * 2)
}
