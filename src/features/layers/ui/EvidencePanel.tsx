import type { Evidence, LayerRole } from '../model/types'
import { roleLabel, roleShort } from '../model/types'

export function EvidencePanel({ evidence, loading, point }: {
  evidence: Evidence | null
  loading: boolean
  point: { x: number; y: number } | null
}) {
  return <section className="panel control evidence-panel">
    <div className="panel-heading"><h2>逐张证据</h2>
      <span className="format">{point ? `${Math.round(point.x)}, ${Math.round(point.y)}` : '未点选'}</span></div>
    {evidence ? <>
      <p className="evidence-summary">
        <span className={`verdict-chip v-${evidence.verdict}`}>{verdictText(evidence.verdict)}</span>
        反光 {Number.isFinite(evidence.share) ? (evidence.share * 100).toFixed(0) + '%' : '—'} · 可分辨度 {(Math.max(0, Math.min(1, evidence.determinacy)) * 100).toFixed(0)}%
      </p>
      <p className="evidence-help">每根柱是一张照片在该层的取值，描边的是留出的斜侧照片；柱下数字是照片编号。点错差分别记在「货品」与「街景」上。</p>
      {(['transmission', 'reflection', 'surface'] as LayerRole[]).map(role => {
        const rows = evidence.rows[role]
        if (!rows.length) return null
        const peak = Math.max(0.05, ...rows.map(row => Number.isFinite(row.sample) ? row.sample : 0))
        const holdout = rows.find(row => row.holdout)
        const missing = rows.filter(row => Number.isNaN(row.sample)).length
        const structured = rows.filter(row => row.structure > 0.008).length
        return <div className="evidence-block" key={role}>
          <h3>{roleLabel[role]}<small>{structured}/{rows.length} 张有纹理</small></h3>
          <div className="evidence-bars">
            {rows.map(row => <span key={row.view} className={row.holdout ? 'live holdout' : 'live'}
              title={`${roleShort[role]} · 照片 ${row.view + 1}${row.holdout ? '（留出）' : ''}${Number.isNaN(row.sample) ? ' · 超出画面' : ''}`}>
              <i className={Number.isNaN(row.sample) ? 'missing' : ''}
                style={{ height: `${Math.max(3, Math.min(100, (Number.isFinite(row.sample) ? row.sample : 0) / peak * 100))}%` }} />
              <b>{row.view + 1}</b>
            </span>)}
          </div>
          <p>{missing ? `${missing} 张照片在该层的视差位置超出画面。` : ''}
            {holdout ? `留出照片在此层取值 ${formatSample(holdout.sample)}。` : '留出照片未覆盖此处。'}</p>
        </div>
      })}
      <div className="holdout-check">
        <h3>留出照片 · 第 {evidence.holdout.view + 1} 张</h3>
        <div className="check-row">
          <span>亮度</span>
          <b className={evidence.holdout.insideBrightness ? 'ok' : 'bad'}>
            {Number.isFinite(evidence.holdout.brightnessError) ? formatLevel(evidence.holdout.brightnessError) : '不可用'}
          </b>
          <small>{evidence.holdout.insideBrightness ? '在噪声容差内' : '超出噪声容差'}</small>
        </div>
        <div className="check-row">
          <span>边缘</span>
          <b className={evidence.holdout.insideEdge ? 'ok' : 'bad'}>
            {Number.isFinite(evidence.holdout.edgeError) ? formatLevel(evidence.holdout.edgeError) + '/px' : '不可用'}
          </b>
          <small>{evidence.holdout.insideEdge ? '在噪声容差内' : '超出噪声容差'}</small>
        </div>
      </div>
    </> : <p className="evidence-empty">{loading ? '正在读取该点的逐张证据…' : '在分层观察里点一个像素，查看它能被哪些照片解释。'}</p>}
  </section>
}

function formatSample(value: number) {
  if (!Number.isFinite(value)) return '不可用'
  return `${(value * 255).toFixed(1)} 级`
}

function formatLevel(value: number) {
  return `±${(value * 255).toFixed(1)} 级`
}

function verdictText(verdict: Evidence['verdict']) {
  switch (verdict) {
    case 'independent': return '两层独立'
    case 'sum-only': return '仅总和'
    case 'surface': return '表面主导'
    case 'unexplained': return '未解释'
    default: return '无覆盖'
  }
}
