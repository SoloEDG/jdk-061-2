import { ArrayPanel } from '../features/array'
import { DownloadPanel, filename, originalImage } from '../features/delivery'
import { FocusPanel } from '../features/focus'
import { Filmstrip, ImportControls } from '../features/photos'
import { AperturePanel, PreviewPane } from '../features/preview'
import { useLab } from './useLab'

export function Workspace() {
  const lab = useLab()
  const { collection, selected, optics, composite } = lab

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
    {collection && selected ? <main>
      <div className="study-title">
        <div><span>当前照片组</span><h2>{collection.name}</h2></div>
        <p>3 × 3 相机阵列<span> / </span> {collection.width} × {collection.height} px</p>
      </div>
      <div className="workspace-grid">
        <div className="canvas-column">
          <PreviewPane frame={selected} image={composite.visible} mode={lab.mode} show={lab.setMode}
            pending={!composite.fresh} pickActive={lab.pickActive} pick={lab.pick} onPick={lab.chooseFocus} />
          <Filmstrip collection={collection} selected={selected.id} choose={lab.chooseFrame} />
        </div>
        <aside className="controls" aria-label="取景与导出控制">
          <ArrayPanel collection={collection} view={optics.view} selected={selected.id} move={lab.move} />
          <FocusPanel plane={optics.plane} pick={lab.pick} pickActive={lab.pickActive} setPlane={lab.manualFocus} toggle={lab.togglePick} />
          <AperturePanel aperture={optics.aperture} adjust={lab.adjustAperture} />
          <DownloadPanel image={lab.mode === 'original' ? originalImage(selected, collection.id) : composite.fresh}
            name={filename(optics, lab.mode, selected)} />
        </aside>
      </div>
      <p className="help">导入预校正的同尺寸 9 张照片。文件名顺序应对应阵列左上到右下。</p>
    </main> : lab.busy && <main className="opening" role="status">正在载入示例照片…</main>}
  </div>
}
