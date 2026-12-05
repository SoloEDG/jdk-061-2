import type { CaptureSet } from '../../../shared/lab'
import { decodeView } from '../lib/decode'

const slots = Array.from({ length: 9 }, (_, i) => ({ x: i % 3 - 1, y: Math.floor(i / 3) - 1 }))

export async function loadStudy(): Promise<CaptureSet> {
  const views = await Promise.all(slots.map(async (camera, index) => {
    const file = await fetch(`/study/view-${index}.webp`)
    if (!file.ok) throw new Error('示例照片读取失败。')
    return decodeView(await file.blob(), `frame-${index}`, `静物 ${index + 1}`, camera)
  }))
  return { id: 'study', name: '水泥与珊瑚', views, width: views[0].width, height: views[0].height }
}

export async function loadFiles(files: readonly File[]): Promise<CaptureSet> {
  if (files.length !== slots.length) throw new Error('请选择 9 张同尺寸照片，文件名按左上至右下排列。')
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
  const views = []
  for (const [index, file] of sorted.entries()) {
    try {
      views.push(await decodeView(file, `frame-${index}`, file.name, slots[index]))
    } catch (error) {
      const message = error instanceof Error ? error.message : '读取失败'
      throw new Error(`${file.name}：${message}`)
    }
  }
  const [first] = views
  if (views.some(view => view.original[0] !== first.original[0] || view.original[1] !== first.original[1])) {
    throw new Error('九张照片需要具有相同的原始尺寸。')
  }
  return { id: crypto.randomUUID(), name: '自定义 3 × 3 阵列', width: first.width, height: first.height, views }
}
