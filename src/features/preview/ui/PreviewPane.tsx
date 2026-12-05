import { useLayoutEffect, useRef } from 'react'
import type { MouseEvent } from 'react'
import { pixelsToCanvas } from '../../../shared/canvas'
import type { Capture, Composite, FocusPick, Point } from '../../../shared/lab'

export function PreviewPane({ frame, image, mode, show, pending, pickActive, pick, onPick }: {
  frame: Capture
  image: Composite | null
  mode: 'refocus' | 'original'
  show: (mode: 'refocus' | 'original') => void
  pending: boolean
  pickActive: boolean
  pick: FocusPick | null
  onPick: (point: Point, mode: 'refocus' | 'original') => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const shown = mode === 'original' ? frame : image
  useLayoutEffect(() => {
    if (canvas.current && shown) pixelsToCanvas(canvas.current, shown.pixels, shown.width, shown.height)
  }, [shown])

  function focusAt(event: MouseEvent<HTMLCanvasElement>) {
    if (!pickActive || !shown || (mode === 'refocus' && pending)) return
    const rect = event.currentTarget.getBoundingClientRect()
    onPick({
      x: Math.max(0, Math.min(frame.width - 1, (event.clientX - rect.left) * frame.width / rect.width)),
      y: Math.max(0, Math.min(frame.height - 1, (event.clientY - rect.top) * frame.height / rect.height)),
    }, mode)
  }

  return <section className="panel preview">
    <div className="preview-heading">
      <div className="preview-name"><span className="signal" aria-hidden="true" /><h2>景深预览</h2></div>
      <div className="mode-switch" aria-label="预览方式">
        <button aria-pressed={mode === 'refocus'} onClick={() => show('refocus')}>重聚焦</button>
        <button aria-pressed={mode === 'original'} onClick={() => show('original')}>当前原照</button>
      </div>
    </div>
    <div className={pickActive ? 'picture picking' : 'picture'} style={{ aspectRatio: frame.width + '/' + frame.height }}>
      <canvas aria-label={mode === 'original' ? '所选原照' : '按当前视角和焦平面重建的照片'} data-mode={mode}
        ref={canvas} hidden={!shown} onClick={focusAt} />
      {pick && mode === 'refocus' && <span className="target-mark" aria-hidden="true"
        style={{ left: (pick.at.x / frame.width) * 100 + '%', top: (pick.at.y / frame.height) * 100 + '%' }} />}
      {!shown && <aside>正在重建画面</aside>}
    </div>
    <div className="preview-foot">
      <span aria-live="polite">{mode === 'original' ? `正在查看 ${frame.title}` : pending ? '正在更新预览…' : '当前画面'}</span>
      {image && <span>{image.sources} 路光线 · {Math.round(image.coverage * 100)}% 覆盖</span>}
    </div>
  </section>
}
