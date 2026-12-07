// Renders the synthetic shop-window capture set used by the sample study.
// Usage: node tools/build-study.mjs tools/window-src public/study
import { readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { PNG } from 'pngjs'

const [sourceDir = 'tools/window-src', outDir = 'public/study'] = process.argv.slice(2)
const W = 640, H = 400
const cameras = Array.from({ length: 9 }, (_, i) => ({ x: i % 3 - 1, y: Math.floor(i / 3) - 1 }))
// Camera translation moves every layer along one epipolar direction, and the rates
// stay parallel across depths: only the magnitude changes. With square pixels and
// an equal-spaced 3x3 array, a layer's registration rate is (s, s).
// Magnitudes in px per camera step: the reflected street is a far virtual image,
// goods sit closer behind the glass, and paint on the glass is closest of all.
const REFLECT_RATE = -3.5
const GOODS_RATE = 13
const SURFACE_RATE = 27

function load(name) {
  const png = PNG.sync.read(readFileSync(join(sourceDir, name)))
  if (png.width !== W || png.height !== H) throw new Error(`${name}: expected ${W}x${H}`)
  return png.data
}
const T = load('T640.png')
const R = load('R640.png')
const S = load('S640.png')

function toSrgb(v) {
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055
}
function toLinear(level) {
  const c = level / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
function sample(data, x, y, channel) {
  // Clamp to the plate edge, then bilinear so layer drift stays smooth.
  const ux = Math.max(0, Math.min(W - 1, x))
  const uy = Math.max(0, Math.min(H - 1, y))
  const x0 = Math.floor(ux), y0 = Math.floor(uy)
  const x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1)
  const fx = ux - x0, fy = uy - y0
  const at = (px, py) => data[(py * W + px) * 4 + channel]
  return at(x0, y0) * (1 - fx) * (1 - fy) + at(x1, y0) * fx * (1 - fy) +
    at(x0, y1) * (1 - fx) * fy + at(x1, y1) * fx * fy
}
function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function render(camera, noiseSeed) {
  const rand = mulberry32(noiseSeed)
  const out = Buffer.alloc(W * H * 4)
  const gx = (camera.x + 0.18) * GOODS_RATE
  const gy = (camera.y + 0.12) * GOODS_RATE
  const rx = (camera.x - 0.5) * REFLECT_RATE
  const ry = (camera.y - 0.35) * REFLECT_RATE
  const sx = camera.x * SURFACE_RATE
  const sy = camera.y * SURFACE_RATE
  // Specular glare on the painted glass depends on the viewing angle, so the
  // surface layer is not constant across the array.
  const flare = 1 + 0.05 * camera.x + 0.02 * camera.y
  const sheen = 1 + 0.03 * camera.x - 0.02 * camera.y
  // Smooth low-frequency sensor read noise, then light per-pixel grain.
  const field = new Float32Array(17 * 12)
  for (let i = 0; i < field.length; i++) field[i] = (rand() - 0.5) * 2
  const fieldAt = (x, y) => {
    const fx = (x / (W - 1)) * 16
    const fy = (y / (H - 1)) * 11
    const x0 = Math.floor(fx), y0 = Math.floor(fy)
    const x1 = Math.min(16, x0 + 1), y1 = Math.min(11, y0 + 1)
    const tx = fx - x0, ty = fy - y0
    return (field[y0 * 17 + x0] * (1 - tx) + field[y0 * 17 + x1] * tx) * (1 - ty) +
      (field[y1 * 17 + x0] * (1 - tx) + field[y1 * 17 + x1] * tx) * ty
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4
    const grain = 0.6 * (rand() - 0.5) + 0.4 * fieldAt(x, y)
    for (let c = 0; c < 3; c++) {
      const t = toLinear(sample(T, x + gx, y + gy, c)) * 0.70
      const r = toLinear(sample(R, x + rx, y + ry, c)) * 0.46 * sheen
      const s = toLinear(sample(S, x + sx, y + sy, c)) * 0.55 * flare
      // Surface coating is part of the glass itself, but it is not doubled by reflection.
      const total = t + r + 0.85 * s
      const noisy = Math.max(0, Math.min(1, toSrgb(Math.min(1, total + grain * 0.004))))
      out[o + c] = Math.round(noisy * 255)
    }
    out[o + 3] = 255
  }
  return out
}

const files = []
for (const [index, camera] of cameras.entries()) {
  const pixels = render(camera, 1000 + index * 7919)
  const png = new PNG({ width: W, height: H })
  pixels.copy(png.data)
  files.push({ index, png })
}
mkdirSync(outDir, { recursive: true })
for (const { index, png } of files) {
  const pngPath = join(outDir, `view-${index}.png`)
  writeFileSync(pngPath, PNG.sync.write(png))
  // WebP needs ImageMagick; without it the PNGs are left in place for inspection.
  try {
    execFileSync('convert', [pngPath, '-quality', '90', '-define', 'webp:method=6', join(outDir, `view-${index}.webp`)])
    unlinkSync(pngPath)
  } catch {
    console.warn(`ImageMagick not found; kept ${pngPath}`)
  }
}
console.log(`wrote ${files.length} views to ${outDir}`)
