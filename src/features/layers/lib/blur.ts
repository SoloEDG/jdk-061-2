export function boxBlur(source: Float32Array, width: number, height: number, radius: number) {
  const r = Math.max(0, Math.round(radius))
  if (r === 0) return source.slice()
  const temp = new Float32Array(source.length)
  const out = new Float32Array(source.length)
  const window = r * 2 + 1
  for (let y = 0; y < height; y++) {
    const row = y * width
    let sum = 0
    for (let k = -r; k <= r; k++) sum += source[row + clamp(k, width)]
    for (let x = 0; x < width; x++) {
      temp[row + x] = sum / window
      sum += source[row + clamp(x + r + 1, width)] - source[row + clamp(x - r, width)]
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0
    for (let k = -r; k <= r; k++) sum += temp[clamp(k, height) * width + x]
    for (let y = 0; y < height; y++) {
      out[y * width + x] = sum / window
      sum += temp[clamp(y + r + 1, height) * width + x] - temp[clamp(y - r, height) * width + x]
    }
  }
  return out
}

function clamp(value: number, limit: number) {
  return value < 0 ? 0 : value > limit - 1 ? limit - 1 : value
}
