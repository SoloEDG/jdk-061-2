import type { LayerResult } from '../model/types'

export function ValidationPanel({ result }: { result: LayerResult | null }) {
  return <section className="panel control validation-panel">
    <div className="panel-heading"><h2>留出校验</h2>
      <span className="format">{result ? `照片 ${result.fit.holdoutView + 1}` : '待算'}</span></div>
    {result ? <>
      <div className="val-row">
        <span>亮度在容差内</span>
        <div className="val-meter"><i style={{ width: `${Math.round(result.explainedBrightness * 100)}%` }} /></div>
        <b>{Math.round(result.explainedBrightness * 100)}%</b>
      </div>
      <div className="val-row">
        <span>边缘在容差内</span>
        <div className="val-meter"><i style={{ width: `${Math.round(result.explainedEdge * 100)}%` }} /></div>
        <b>{Math.round(result.explainedEdge * 100)}%</b>
      </div>
      <p className="val-note">容差由噪声上限换算：亮度 ±{(result.brightnessTolerance * 255).toFixed(1)} 级，
        边缘 ±{(result.edgeTolerance * 255).toFixed(1)} 级/px。留出的斜侧照片没有参与估计，
        绿色区域两层叠回能解释，红色区域需要另一层或改参数。</p>
      <p className="val-note">回投误差中位 {fmt(result.fit.residual)} · 反光占比越界 {(result.clampedFraction * 100).toFixed(1)}%</p>
    </> : <p className="val-note">分析完成后在此对照留出照片。</p>}
  </section>
}

function fmt(value: number) {
  return `${(value * 255).toFixed(1)} 级`
}
