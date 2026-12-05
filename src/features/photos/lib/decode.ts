import type { Capture, Point } from '../../../shared/lab'
import { canvas2d } from '../../../shared/canvas'

const MAX_PIXELS = 20_000_000
const MAX_WIDTH = 900
const MAX_HEIGHT = 650

export async function decodeView(file: Blob, id: string, title: string, camera: Point): Promise<Capture & { original: readonly [number, number] }> {
  if (file.size > 28_000_000) throw new Error('单张照片请控制在 28 MB 以内。')
  const bitmap = await createImageBitmap(file)
  try {
    if (bitmap.width * bitmap.height > MAX_PIXELS) throw new Error('单张照片请控制在 2000 万像素以内。')
    const scale = Math.min(1, MAX_WIDTH / bitmap.width, MAX_HEIGHT / bitmap.height)
    const width = Math.round(bitmap.width * scale)
    const height = Math.round(bitmap.height * scale)
    if (Math.min(width, height) < 24) throw new Error('图像短边至少为 24 像素。')
    const { canvas, context } = canvas2d(width, height)
    context.drawImage(bitmap, 0, 0, width, height)
    const thumbnail = canvas2d(90, Math.max(20, Math.round(90 * height / width)))
    thumbnail.context.drawImage(canvas, 0, 0, thumbnail.canvas.width, thumbnail.canvas.height)
    return {
      id, title, camera, width, height, original: [bitmap.width, bitmap.height],
      pixels: context.getImageData(0, 0, width, height).data,
      thumbnail: thumbnail.canvas.toDataURL('image/jpeg', 0.77),
    }
  } finally {
    bitmap.close()
  }
}
