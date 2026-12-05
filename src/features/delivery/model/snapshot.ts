import type { Capture, Composite, Optics } from '../../../shared/lab'

export type DeliveryImage = Pick<Composite, 'width' | 'height' | 'pixels' | 'key'>

export function originalImage(frame: Capture, setId: string): DeliveryImage {
  return { width: frame.width, height: frame.height, pixels: frame.pixels, key: `${setId}:${frame.id}` }
}

export function filename(optics: Optics, mode: 'refocus' | 'original', source: Capture) {
  if (mode === 'original') return `光场原照-${source.camera.x}-${source.camera.y}.png`
  return `光场-焦面${optics.plane}-视角${optics.view.x}_${optics.view.y}-光圈${optics.aperture}.png`
}
