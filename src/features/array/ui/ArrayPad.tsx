import type { PointerEvent } from 'react'
import type { CaptureSet, Point } from '../../../shared/lab'
import { axisPosition, gridAxis } from '../lib/gridMetrics'

export function ArrayPad({ collection, selected, view, move }: {
  collection: CaptureSet
  selected: string
  view: Point
  move: (view: Point) => void
}) {
  function track(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    move({ x: gridAxis((event.clientX - rect.left) / rect.width), y: gridAxis((event.clientY - rect.top) / rect.height) })
  }
  return <div className="array-pad" aria-hidden="true" onPointerDown={event => {
    event.currentTarget.setPointerCapture(event.pointerId)
    track(event)
  }} onPointerMove={event => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) track(event)
  }}>
    {collection.views.map(frame => <span key={frame.id} className={frame.id === selected ? 'node selected' : 'node'} style={{
      left: axisPosition(frame.camera.x) + '%', top: axisPosition(frame.camera.y) + '%',
    }} />)}
    <span className="view-node" style={{ left: axisPosition(view.x) + '%', top: axisPosition(view.y) + '%' }} />
  </div>
}
