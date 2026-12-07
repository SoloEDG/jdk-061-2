import type { CaptureSet, Composite, Optics, Point } from '../../../shared/lab'
import { distanceSq } from '../../../shared/math'
import { linearRgbToLevels } from '../../../shared/color'
import { addBilinear } from './sample'

export function integrate(set: CaptureSet, optics: Optics, key: string): Composite {
  const { width, height } = set
  const { view, aperture, plane } = optics
  const distance = Math.min(...set.views.map(frame => distanceSq(frame.camera, view)))
  const spread = 0.055 + aperture * aperture * 0.74
  const rays = set.views.map(frame => ({
    frame,
    offset: { x: (view.x - frame.camera.x) * plane, y: (view.y - frame.camera.y) * plane } satisfies Point,
    angleWeight: Math.exp(-(distanceSq(frame.camera, view) - distance) / spread),
  })).filter(ray => ray.angleWeight >= 0.012)
  const total = rays.reduce((sum, ray) => sum + ray.angleWeight, 0)
  const pixels = new Uint8ClampedArray(width * height * 4)
  const sum = new Float64Array(4)
  let coverage = 0
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    sum.fill(0)
    for (const { frame, offset, angleWeight } of rays) {
      addBilinear(sum, frame.pixels, width, height, x + offset.x, y + offset.y, angleWeight)
    }
    const energy = sum[3]
    if (energy < 0.005) continue
    const relative = energy / total
    coverage += relative
    linearRgbToLevels(sum[0] / energy, sum[1] / energy, sum[2] / energy, pixels, (y * width + x) * 4,
      Math.min(255, Math.round(relative * 255)))
  }
  return { key, width, height, pixels, sources: rays.length, coverage: coverage / (width * height) }
}
