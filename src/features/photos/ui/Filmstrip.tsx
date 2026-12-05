import type { CaptureSet } from '../../../shared/lab'

export function Filmstrip({ collection, selected, choose }: {
  collection: CaptureSet
  selected: string
  choose: (id: string) => void
}) {
  return <section className="filmstrip panel">
    <div className="film-head"><h2>原照序列</h2><span>{collection.views.length} 张 · {collection.width} × {collection.height}</span></div>
    <div className="frames">
      {collection.views.map((frame, index) => <button key={frame.id} type="button" className="frame"
        aria-label={`原照 ${index + 1} ${frame.title}`} aria-pressed={frame.id === selected} onClick={() => choose(frame.id)}>
        <img src={frame.thumbnail} alt="" />
        <span>{String(index + 1).padStart(2, '0')}</span>
      </button>)}
    </div>
  </section>
}
