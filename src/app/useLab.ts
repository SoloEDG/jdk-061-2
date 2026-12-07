import { useEffect, useMemo, useRef, useState } from 'react'
import { home, nearestCamera, viewPosition } from '../features/array'
import { defaultPlane, focusPlane, pickFocus } from '../features/focus'
import { useLayers } from '../features/layers/lib/useLayers'
import { defaultSettings, normalizeRanges } from '../features/layers/model/settings'
import type { ViewId } from '../features/layers/ui/maps'
import { loadFiles, loadStudy } from '../features/photos'
import { checkedAperture, defaultAperture, useComposite } from '../features/preview'
import type { CaptureSet, FocusPick, Point } from '../shared/lab'

export type ViewMode = 'refocus' | 'original'

export function useLab() {
  const [collection, setCollection] = useState<CaptureSet | null>(null)
  const [busy, setBusy] = useState(true)
  const [problem, setProblem] = useState('')
  const [view, setView] = useState(home)
  const [plane, setPlane] = useState(defaultPlane)
  const [aperture, setAperture] = useState(defaultAperture)
  const [mode, setMode] = useState<ViewMode>('refocus')
  const [pick, setPick] = useState<FocusPick | null>(null)
  const [pickActive, setPickActive] = useState(false)
  const [layerView, setLayerView] = useState<ViewId>('transmission')
  const [layerPickActive, setLayerPickActive] = useState(false)
  const [settings, setSettings] = useState(defaultSettings)
  const requestId = useRef(0)
  const optics = useMemo(() => ({ view, plane, aperture }), [view, plane, aperture])
  const composite = useComposite(collection, optics)
  const selected = collection ? nearestCamera(collection.views, optics.view) : null
  const params = useMemo(() => ({
    anchorView: settings.anchorView,
    holdoutView: settings.holdoutView,
    includeSurface: settings.includeSurface,
  }), [settings.anchorView, settings.holdoutView, settings.includeSurface])
  const layers = useLayers(collection,
    { ...params, holdoutView: settings.holdoutView },
    settings.ranges)

  function fetchSet(task: () => Promise<CaptureSet>) {
    const id = ++requestId.current
    setBusy(true)
    setProblem('')
    void task().then(set => {
      if (id !== requestId.current) return
      setCollection(set)
      setView(home)
      setPlane(defaultPlane)
      setAperture(defaultAperture)
      setMode('refocus')
      setPick(null)
      setPickActive(false)
      setLayerPickActive(false)
    }).catch((err: unknown) => {
      if (id === requestId.current) setProblem(err instanceof Error ? err.message : '读取照片失败')
    }).finally(() => {
      if (id === requestId.current) setBusy(false)
    })
  }

  useEffect(() => {
    fetchSet(loadStudy)
    return () => { requestId.current++ }
  }, [])

  function move(next: Point) {
    setPick(null)
    const snapped = viewPosition(next)
    setView(current => current.x === snapped.x && current.y === snapped.y ? current : snapped)
  }

  function chooseFrame(id: string) {
    const frame = collection?.views.find(item => item.id === id)
    if (frame) move(frame.camera)
  }

  function manualFocus(next: number) {
    setPick(null)
    setPlane(focusPlane(next))
  }

  function chooseFocus(point: Point, source: ViewMode) {
    if (!collection || !selected) return
    const observation = pickFocus(collection, selected, point, source === 'original' ? selected.camera : view)
    setPick(observation)
    if (observation.confidence >= 0.12) {
      setPlane(observation.plane)
      setPickActive(false)
    }
  }

  function adjustRanges(next: Partial<typeof settings.ranges>) {
    setSettings(current => ({ ...current, ranges: normalizeRanges({ ...current.ranges, ...next }) }))
  }

  return {
    collection, busy, problem, optics, mode, pick, pickActive, composite, selected,
    settings, layers, layerView, layerPickActive,
    load: (files: File[]) => fetchSet(() => loadFiles(files)),
    study: () => fetchSet(loadStudy),
    move, chooseFrame, manualFocus, chooseFocus, setMode,
    adjustAperture: (next: number) => setAperture(checkedAperture(next)),
    togglePick: () => setPickActive(value => !value),
    setLayerView,
    toggleLayerPick: () => setLayerPickActive(value => !value),
    pickLayerPoint: (at: Point) => layers.pick(at),
    setAnchor: (anchorView: number) => setSettings(current => ({
      ...current,
      anchorView,
      holdoutView: anchorView === current.holdoutView ? (anchorView === 0 ? 8 : 0) : current.holdoutView,
    })),
    setHoldout: (holdoutView: number) => setSettings(current => ({ ...current, holdoutView })),
    toggleSurface: () => setSettings(current => ({ ...current, includeSurface: !current.includeSurface })),
    adjustRanges,
  }
}
