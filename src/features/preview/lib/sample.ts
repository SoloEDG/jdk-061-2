const srgbToLinear = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})
const linearToSrgb = Uint8Array.from({ length: 4097 }, (_, i) => {
  const c = i / 4096
  return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055))
})

export function writeLinearPixel(out: Uint8ClampedArray, offset: number, r: number, g: number, b: number, energy: number, alpha: number) {
  out[offset] = linearToSrgb[Math.min(4096, Math.round(4096 * r / energy))]
  out[offset + 1] = linearToSrgb[Math.min(4096, Math.round(4096 * g / energy))]
  out[offset + 2] = linearToSrgb[Math.min(4096, Math.round(4096 * b / energy))]
  out[offset + 3] = alpha
}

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
