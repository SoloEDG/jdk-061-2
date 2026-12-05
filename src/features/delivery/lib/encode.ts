import type { DeliveryImage } from '../model/snapshot'
import { canvas2d } from '../../../shared/canvas'

export function encodePng(image: DeliveryImage): Promise<Blob> {
  const { canvas, context } = canvas2d(image.width, image.height)
  context.putImageData(new ImageData(image.pixels, image.width, image.height), 0, 0)
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG 编码失败')), 'image/png')
  })
}
