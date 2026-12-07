import { useMemo } from 'react'
import { ArrayPanel } from '../features/array'
import { DownloadPanel, filename, originalImage } from '../features/delivery'
import { FocusPanel } from '../features/focus'
import { EvidencePanel } from '../features/layers/ui/EvidencePanel'
import { LayerDownloadPanel } from '../features/layers/ui/LayerDownloadPanel'
import { LayerPane } from '../features/layers/ui/LayerPane'
import { RangesPanel } from '../features/layers/ui/RangesPanel'
import { ValidationPanel } from '../features/layers/ui/ValidationPanel'
import { mapFor } from '../features/layers/ui/maps'
import { Filmstrip, ImportControls } from '../features/photos'
import { AperturePanel, PreviewPane } from '../features/preview'
import { useLab } from './useLab'

export function Workspace() {
  const lab = useLab()
  const { collection, selected, optics, composite, layers } = lab
  const layerImage = useMemo(() => (layers.result ? mapFor(layers.result, lab.layerView) : null), [layers.result, lab.layerView])
  const pickedVerdict = layers.result && layers.evidence ? layers.evidence.verdict : null

  return <div className="workspace">
    <header className="masthead">
      <div className="wordmark">
        <span className="brand-icon" aria-hidden="true"><i /><i /><i /></span>
        <div><h1>光场暗房</h1><p>光场照片重聚焦实验室</p></div>
      </div>
      <ImportControls load={lab.load} study={lab.study} busy={lab.busy} />
    </header>
    {lab.problem && <div role="alert" className="problem">{lab.problem}</div>}
    {composite.error && <div role="alert" className="problem">景深预览计算失败。请重新打开实验台。</div>}
    {layers.error && <div role="alert" className="problem">分层推算失败：{layers.error}。可缩小照片或重开实验台。</div>}
    {collection && selected ? <main>
      <div className="study-title">
        <div><span>当前照片组</span><h2>{collection.name}</h2></div>
        <p>3 × 3 相机阵列<span> / </span> {collection.width} × {collection.height} px</p>
      </div>
      <div className="workspace-grid">
        <div className="canvas-column">
          <PreviewPane frame={selected} image={composite.visible} mode={lab.mode} show={lab.setMode}
            pending={!composite.fresh} pickActive={lab.pickActive} pick={lab.pick} onPick={lab.chooseFocus} />
          <LayerPane result={layers.result} view={lab.layerView} show={lab.setLayerView} image={layerImage}
            busy={layers.busy} pickActive={lab.layerPickActive} pick={pickedVerdict}
            onPick={lab.pickLayerPoint} onTogglePick={lab.toggleLayerPick} />
          <Filmstrip collection={collection} selected={selected.id} choose={lab.chooseFrame} />
        </div>
        <aside className="controls" aria-label="取景、分层与导出控制">
          <ArrayPanel collection={collection} view={optics.view} selected={selected.id} move={lab.move} />
          <FocusPanel plane={optics.plane} pick={lab.pick} pickActive={lab.pickActive} setPlane={lab.manualFocus} toggle={lab.togglePick} />
          <AperturePanel aperture={optics.aperture} adjust={lab.adjustAperture} />
          <RangesPanel result={layers.result}
            shareMin={lab.settings.ranges.shareMin} shareMax={lab.settings.ranges.shareMax}
            noiseMin={lab.settings.ranges.noiseMin} noiseMax={lab.settings.ranges.noiseMax}
            anchor={lab.settings.anchorView} holdout={lab.settings.holdoutView} includeSurface={lab.settings.includeSurface}
            adjust={lab.adjustRanges} setAnchor={lab.setAnchor} setHoldout={lab.setHoldout} toggleSurface={lab.toggleSurface} />
          <ValidationPanel result={layers.result} />
          <LayerDownloadPanel result={layers.result} />
          <EvidencePanel evidence={layers.evidence} loading={layers.evidenceLoading}
            point={layers.evidence ? layers.evidence.at : null} />
          <DownloadPanel image={lab.mode === 'original' ? originalImage(selected, collection.id) : composite.fresh}
            name={filename(optics, lab.mode, selected)} />
        </aside>
      </div>
      <p className="help">导入预校正的同尺寸 9 张照片。文件名顺序应对应阵列左上到右下。分层推算会留出所选的斜侧照片，只用其余照片估计两层与玻璃表面，再用留出照片检查重建的亮度与边缘。</p>
    </main> : lab.busy && <main className="opening" role="status">正在载入示例照片…</main>}
  </div>
}
