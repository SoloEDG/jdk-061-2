import { useLayoutEffect, useRef } from 'react'
import type { MouseEvent } from 'react'
import type { LayerResult, Verdict } from '../model/types'
import { verdictColor, verdictLabel, verdictOrder } from '../model/types'
import type { ViewId } from './maps'
import { verdictShare } from './maps'

const viewOptions: readonly { id: ViewId; label: string; note: string }[] = [
  { id: 'transmission', label: '透射', note: '窗内货品' },
  { id: 'reflection', label: '反射', note: '街面倒影' },
  { id: 'surface', label: '表面', note: '油彩/高光' },
  { id: 'composed', label: '叠回', note: '三层重建' },
  { id: 'validation', label: '校验', note: '留出照片' },
  { id: 'ambiguity', label: '歧义', note: '共享图' },
]

export function LayerPane({
  result, view, show, image, busy, pickActive, pick, onPick, onTogglePick,
}: {
  result: LayerResult | null
  view: ViewId
  show: (view: ViewId) => void
  image: { width: number; height: number; pixels: Uint8ClampedArray<ArrayBuffer>; key: string } | null
  busy: boolean
  pickActive: boolean
  pick: Verdict | null
  onPick: (at: { x: number; y: number }) => void
  onTogglePick: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    if (!canvas.current || !image) return
    canvas.current.width = image.width
    canvas.current.height = image.height
    const context = canvas.current.getContext('2d', { willReadFrequently: true })
    context?.putImageData(new ImageData(image.pixels, image.width, image.height), 0, 0)
  }, [image])

  function pickAt(event: MouseEvent<HTMLCanvasElement>) {
    if (!pickActive || !image) return
    const rect = event.currentTarget.getBoundingClientRect()
    onPick({
      x: Math.max(0, Math.min(image.width - 1, (event.clientX - rect.left) * image.width / rect.width)),
      y: Math.max(0, Math.min(image.height - 1, (event.clientY - rect.top) * image.height / rect.height)),
    })
  }

  const current = viewOptions.find(option => option.id === view) ?? viewOptions[0]
  const shares = result ? verdictShare(result) : null

  return <section className="panel preview layer-pane">
    <div className="preview-heading">
      <div className="preview-name"><span className="signal" aria-hidden="true" /><h2>分层观察</h2></div>
      <div className="mode-switch" role="group" aria-label="分层视图">
        {viewOptions.map(option => <button key={option.id} type="button" aria-pressed={view === option.id}
          title={option.note} onClick={() => show(option.id)}>{option.label}</button>)}
      </div>
    </div>
    <div className={pickActive ? 'picture picking' : 'picture'} style={{ aspectRatio: result ? result.width + '/' + result.height : '4/3' }}>
      {image && <canvas ref={canvas} aria-label={`${current.label}图层：${current.note}`} onClick={pickAt} />}
      {!image && <aside>{busy ? '正在推算两层与表面…' : '等待分析结果'}</aside>}
      {pick !== null && <span className="layer-pick" aria-live="polite" style={{ borderColor: `${renderColor(verdictColor[pick])}` }}>{verdictLabel[pick]}</span>}
    </div>
    <div className="layer-foot">
      <div className="layer-legend" aria-label="像素判定占比">
        {result && shares && verdictOrder.map(name => <span key={name} className={pick === name ? 'on' : ''}>
          <i style={{ background: `rgb(${renderColor(verdictColor[name])})` }} />{verdictLabel[name]}
          <b>{Math.round(shares[name] * 100)}%</b>
        </span>)}
      </div>
      <button type="button" className="quiet pick-toggle" aria-pressed={pickActive} onClick={onTogglePick}>
        {pickActive ? '取消点选' : '点选像素查证据'}
      </button>
    </div>
  </section>
}

function renderColor(color: readonly [number, number, number]) {
  return `${color[0]},${color[1]},${color[2]}`
}
