const SRGB_LEVELS = 4096

export const srgbToLinear = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})

export const linearToSrgb = Uint8Array.from({ length: SRGB_LEVELS + 1 }, (_, i) => {
  const c = i / SRGB_LEVELS
  return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055))
})

export function linearToLevel(value: number) {
  return linearToSrgb[Math.max(0, Math.min(SRGB_LEVELS, Math.round(value * SRGB_LEVELS)))]
}

export function linearRgbToLevels(r: number, g: number, b: number, out: Uint8ClampedArray, offset: number, alpha = 255) {
  out[offset] = linearToSrgb[Math.max(0, Math.min(SRGB_LEVELS, Math.round(r * SRGB_LEVELS)))]
  out[offset + 1] = linearToSrgb[Math.max(0, Math.min(SRGB_LEVELS, Math.round(g * SRGB_LEVELS)))]
  out[offset + 2] = linearToSrgb[Math.max(0, Math.min(SRGB_LEVELS, Math.round(b * SRGB_LEVELS)))]
  out[offset + 3] = alpha
}

export const LUMA_WEIGHTS = [0.2126, 0.7152, 0.0722] as const
