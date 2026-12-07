/** sRGB code-value noise expressed as a linear-light luma difference at mid-grey. */
export function linearNoise(codeValue: number) {
  const mid = 0.5
  const delta = Math.max(0, codeValue) / 255
  return Math.abs(srgbToLinear(Math.min(1, mid + delta)) - srgbToLinear(mid))
}

export function srgbToLinear(v: number) {
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}
