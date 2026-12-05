import type { FocusPick } from '../../../shared/lab'
import { planeRange, presets } from '../model/plane'

export function FocusPanel({ plane, pick, pickActive, setPlane, toggle }: {
  plane: number
  pick: FocusPick | null
  pickActive: boolean
  setPlane: (value: number) => void
  toggle: () => void
}) {
  return <section className="panel control focus-panel">
    <div className="panel-heading"><h2>焦平面</h2><output className="readout">{plane.toFixed(2)} <span>px / 格</span></output></div>
    <label className="visually-hidden" htmlFor="plane">焦平面深度</label>
    <input id="plane" type="range" min={planeRange.min} max={planeRange.max} step="0.25" value={plane}
      onChange={event => setPlane(event.currentTarget.valueAsNumber)} />
    <div className="presets">{presets.map(preset => <button type="button" key={preset.name}
      aria-pressed={plane === preset.value} onClick={() => setPlane(preset.value)}>{preset.name}</button>)}</div>
    <button className="focus-toggle" type="button" aria-pressed={pickActive} onClick={toggle}><span aria-hidden="true">⊕</span> {pickActive ? '取消画面选焦' : '在画面选焦'}</button>
    <p role="status">{pick
      ? pick.confidence >= 0.12 ? `照片支持度 ${Math.round(pick.confidence * 100)}%` : '该点跨照片证据不足。可试邻近纹样。'
      : pickActive ? '点选画面中有纹样的区域。' : '也可用方向键精细调整焦平面。'}</p>
  </section>
}
