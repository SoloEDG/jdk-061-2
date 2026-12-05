export function AperturePanel({ aperture, adjust }: { aperture: number; adjust: (value: number) => void }) {
  return <section className="panel control">
    <div className="panel-heading"><h2>虚拟光圈</h2><output className="readout">{aperture.toFixed(2)} <span>格</span></output></div>
    <label className="visually-hidden" htmlFor="aperture">虚拟光圈大小</label>
    <input id="aperture" type="range" min="0" max="1.6" step="0.05" value={aperture}
      onChange={event => adjust(event.currentTarget.valueAsNumber)} />
    <div className="scale-label"><span>小 · 景深较长</span><span>大 · 景深较浅</span></div>
  </section>
}
