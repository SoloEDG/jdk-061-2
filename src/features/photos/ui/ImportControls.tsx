export function ImportControls({ load, study, busy }: {
  load: (files: File[]) => void
  study: () => void
  busy: boolean
}) {
  return <div className="import-controls">
    <button type="button" onClick={study} disabled={busy}>示例照片</button>
    <label className="button upload" title="导入同尺寸的 9 张照片，按文件名从左上至右下排序">
      <span aria-hidden="true">＋</span> 导入照片
      <input className="visually-hidden" aria-label="导入照片" type="file" accept="image/*" multiple disabled={busy} onChange={event => {
        const files = Array.from(event.currentTarget.files ?? [])
        if (files.length) load(files)
        event.currentTarget.value = ''
      }} />
    </label>
  </div>
}
