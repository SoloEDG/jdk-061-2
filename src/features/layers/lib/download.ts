import { canvas2d } from '../../../shared/canvas.ts'

export type PngSource = Readonly<{ width: number; height: number; pixels: Uint8ClampedArray<ArrayBuffer> }>

export function encodeLayerPng(image: PngSource): Promise<Blob> {
  const { canvas, context } = canvas2d(image.width, image.height)
  context.putImageData(new ImageData(image.pixels, image.width, image.height), 0, 0)
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('PNG 编码失败'))), 'image/png')
  })
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.download = name
  anchor.href = url
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1200)
}
