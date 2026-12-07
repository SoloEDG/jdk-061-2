import type { LayerResult } from '../model/types'
import { obliqueViews, viewNames } from '../model/settings'

export function RangesPanel({ result, shareMin, shareMax, noiseMin, noiseMax, anchor, holdout, includeSurface,
  adjust, setAnchor, setHoldout, toggleSurface }: {
  result: LayerResult | null
  shareMin: number
  shareMax: number
  noiseMin: number
  noiseMax: number
  anchor: number
  holdout: number
  includeSurface: boolean
  adjust: (next: { shareMin?: number; shareMax?: number; noiseMin?: number; noiseMax?: number }) => void
  setAnchor: (index: number) => void
  setHoldout: (index: number) => void
  toggleSurface: () => void
}) {
  const depths = result?.fit.depths ?? []
  return <section className="panel control ranges-panel">
    <div className="panel-heading"><h2>可测范围</h2>
      <span className="format">{result ? `${result.fit.elapsedMs} ms` : '待算'}</span></div>

    <div className="range-block">
      <label className="range-title"><span>反光强弱占比</span><output>{shareMin.toFixed(2)} – {shareMax.toFixed(2)}</output></label>
      <div className="dual-range">
        <input type="range" aria-label="反光占比下限" min="0" max="1" step="0.02" value={shareMin}
          onChange={event => adjust({ shareMin: event.currentTarget.valueAsNumber })} />
        <input type="range" aria-label="反光占比上限" min="0" max="1" step="0.02" value={shareMax}
          onChange={event => adjust({ shareMax: event.currentTarget.valueAsNumber })} />
      </div>
      <p>{result ? `实测中位 ${(result.meanShare * 100).toFixed(0)}% · 越界像素 ${(result.clampedFraction * 100).toFixed(1)}%` : '给一个能测出的区间，而不是一个点。'}</p>
    </div>

    <div className="range-block">
      <label className="range-title"><span>拍摄噪声</span><output>{noiseMin.toFixed(1)} – {noiseMax.toFixed(1)} 级</output></label>
      <div className="dual-range">
        <input type="range" aria-label="噪声下限" min="0" max="40" step="0.5" value={noiseMin}
          onChange={event => adjust({ noiseMin: event.currentTarget.valueAsNumber })} />
        <input type="range" aria-label="噪声上限" min="0" max="40" step="0.5" value={noiseMax}
          onChange={event => adjust({ noiseMax: event.currentTarget.valueAsNumber })} />
      </div>
      <p>亮度容差按噪声上限换算：{result ? `±${(result.brightnessTolerance * 255).toFixed(1)} 级` : '待算'}。</p>
    </div>

    <div className="range-block">
      <label className="select-row"><span>估计用哪张</span>
        <select aria-label="估计基准照片" value={anchor} onChange={event => setAnchor(Number(event.currentTarget.value))}>
          {viewNames.map((name, index) => <option key={index} value={index}>{index + 1} · {name}</option>)}
        </select>
      </label>
      <label className="select-row"><span>留出哪张斜侧</span>
        <select aria-label="留出斜侧照片" value={holdout} onChange={event => setHoldout(Number(event.currentTarget.value))}>
          {obliqueViews(anchor).map(index => <option key={index} value={index}>{index + 1} · {viewNames[index]}</option>)}
        </select>
      </label>
    </div>

    <button type="button" className="focus-toggle" aria-pressed={includeSurface} onClick={toggleSurface}>
      <span aria-hidden="true">◐</span> {includeSurface ? '已计入玻璃表面层' : '只解两层（无表面层）'}
    </button>

    <dl className="depth-list">
      {depths.map(depth => <div key={depth.role}>
        <dt>{roleName(depth.role)}</dt>
        <dd>{depth.rate.toFixed(1)} <small>px/格</small></dd>
        <dd className="meter" aria-label={`${roleName(depth.role)}纹理支持度`}>
          <i style={{ width: `${Math.round(Math.max(0, Math.min(1, depth.support)) * 100)}%` }} /></dd>
      </div>)}
      {!depths.length && <div><dt>视差</dt><dd>—</dd><dd className="meter" /></div>}
    </dl>
    <p className="depth-note">沿平移方向测得的每格位移；越靠前的层离相机越近。</p>
  </section>
}

function roleName(role: string) {
  return role === 'transmission' ? '透射' : role === 'reflection' ? '反射' : '表面'
}
