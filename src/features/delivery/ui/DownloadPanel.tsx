import { useRef, useState } from 'react'
import { encodePng } from '../lib/encode'
import { saveBlob } from '../lib/save'
import type { DeliveryImage } from '../model/snapshot'

export function DownloadPanel({ image, name }: { image: DeliveryImage | null; name: string }) {
  const [busy, setBusy] = useState(false)
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const latest = useRef<string | undefined>(undefined)
  latest.current = image?.key

  async function download() {
    if (!image) return
    setBusy(true)
    setErrorKey(null)
    try {
      const file = await encodePng(image)
      if (image.key === latest.current) saveBlob(file, name)
    } catch {
      setErrorKey(image.key)
    } finally {
      setBusy(false)
    }
  }

  return <section className="panel control output-panel">
    <div className="panel-heading"><h2>图像导出</h2><span className="format">PNG</span></div>
    <button type="button" className="download" disabled={!image || busy} onClick={() => void download()}>
      <span aria-hidden="true">↓</span> {busy ? '正在编码…' : '下载当前画面'}
    </button>
    <p aria-live="polite">{image && image.key === errorKey ? '导出失败，请重试。' :
      image ? `${image.width} × ${image.height} · 保留透明边缘` : '等待预览更新'}</p>
  </section>
}
