import type { CaptureSet, Point } from '../../../shared/lab'
import { home } from '../model/position'
import { ArrayPad } from './ArrayPad'

export function ArrayPanel({ collection, selected, view, move }: {
  collection: CaptureSet
  selected: string
  view: Point
  move: (next: Point) => void
}) {
  return <section className="panel control array-panel">
    <div className="panel-heading"><h2>相机阵列</h2><button type="button" className="quiet" onClick={() => move(home)}>回到中央</button></div>
    <div className="array-ui">
      <ArrayPad collection={collection} selected={selected} view={view} move={move} />
      <div className="view-inputs">
        <label><span>水平视角 <output>{view.x.toFixed(2)}</output></span>
          <input type="range" aria-label="水平视角" min="-1" max="1" step="0.05" value={view.x} onChange={event => move({ ...view, x: event.currentTarget.valueAsNumber })} /></label>
        <label><span>垂直视角 <output>{view.y.toFixed(2)}</output></span>
          <input type="range" aria-label="垂直视角" min="-1" max="1" step="0.05" value={view.y} onChange={event => move({ ...view, y: event.currentTarget.valueAsNumber })} /></label>
      </div>
    </div>
  </section>
}
