import { srgbToLinear } from '../../../shared/color'

export function addBilinear(target: Float64Array, data: Uint8ClampedArray, width: number, height: number, x: number, y: number, angleWeight: number) {
  if (x < 0 || y < 0 || x > width - 1 || y > height - 1) return
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const nextX = Math.min(width - 1, ix + 1)
  const nextY = Math.min(height - 1, iy + 1)
  const fx = x - ix
  const fy = y - iy
  const i0 = (iy * width + ix) * 4
  const i1 = (iy * width + nextX) * 4
  const i2 = (nextY * width + ix) * 4
  const i3 = (nextY * width + nextX) * 4
  const w0 = angleWeight * (1 - fx) * (1 - fy) * data[i0 + 3] / 255
  const w1 = angleWeight * fx * (1 - fy) * data[i1 + 3] / 255
  const w2 = angleWeight * (1 - fx) * fy * data[i2 + 3] / 255
  const w3 = angleWeight * fx * fy * data[i3 + 3] / 255
  target[3] += w0 + w1 + w2 + w3
  for (let channel = 0; channel < 3; channel++) {
    target[channel] += srgbToLinear[data[i0 + channel]] * w0 + srgbToLinear[data[i1 + channel]] * w1 +
      srgbToLinear[data[i2 + channel]] * w2 + srgbToLinear[data[i3 + channel]] * w3
  }
}

export { srgbToLinear }
