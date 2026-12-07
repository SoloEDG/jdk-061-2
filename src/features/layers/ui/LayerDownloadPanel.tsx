import { useState } from 'react'
import type { LayerResult } from '../model/types'
import { mapFor } from './maps'
import { encodeLayerPng, saveBlob } from '../lib/download'

const downloads = [
  { id: 'transmission', label: '透射图', note: '窗内货品' },
  { id: 'reflection', label: '反射图', note: '街面倒影' },
  { id: 'surface', label: '表面图', note: '玻璃油彩' },
  { id: 'ambiguity', label: '共享歧义图', note: '两层同读' },
  { id: 'validation', label: '留出校验图', note: '斜侧照片' },
] as const

export function LayerDownloadPanel({ result }: { result: LayerResult | null }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function download(id: (typeof downloads)[number]['id'], label: string) {
    if (!result) return
    setBusy(id)
    setError(null)
    try {
      const image = mapFor(result, id)
      const blob = await encodeLayerPng(image)
      saveBlob(blob, `玻璃分层-${label}-${result.key.slice(-6)}.png`)
    } catch {
      setError(id)
    } finally {
      setBusy(null)
    }
  }

  return <section className="panel control download-panel">
    <div className="panel-heading"><h2>分层导出</h2><span className="format">PNG</span></div>
    <div className="download-grid">
      {downloads.map(item => <button key={item.id} type="button" className="download small"
        disabled={!result || busy !== null} onClick={() => void download(item.id, item.label)}>
        <span aria-hidden="true">↓</span> {busy === item.id ? '编码中…' : item.label}
        <small>{item.note}</small>
      </button>)}
    </div>
    <p aria-live="polite">{error ? '导出失败，请重试。' : result
      ? `共同曝光 · ${result.width} × ${result.height} · 反光中位 ${(result.meanShare * 100).toFixed(0)}%`
      : '等待分析结果'}</p>
  </section>
}
