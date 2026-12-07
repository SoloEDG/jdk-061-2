import type { CaptureSet, Point } from '../../../shared/lab.ts'
import type { AnalysisParams, Evidence, EvidenceRow, LayerResult, LayerRole, Ranges } from '../model/types.ts'
import { orderedRoles } from '../model/types.ts'
import { peelDepths } from './rates.ts'
import { analyseLayers, edgesOf, predictView, solveLayers } from './solve.ts'
import { linearNoise } from './noise.ts'
import { buildStack, gradientAt, luminance, sampleLayer, sampleRgb } from './stack.ts'
import { determinacyAt } from './determinacy.ts'
import type { Stack } from './stack.ts'

/** Analysis width cap; the worker stays single-threaded and range changes stay cheap. */
const analysisWidth = 640

export type Cache = {
  set: CaptureSet | null
  ranges: Ranges | null
  params: AnalysisParams | null
  stack: Stack | null
  rates: Record<LayerRole, number> | null
  depths: ReturnType<typeof peelDepths>['depths'] | null
  solved: ReturnType<typeof solveLayers> | null
  analysis: ReturnType<typeof analyseLayers> | null
  residual: Float32Array | null
  solvedMs: number
}

const cache: Cache = {
  set: null, ranges: null, params: null, stack: null, rates: null, depths: null, solved: null, analysis: null,
  residual: null, solvedMs: 0,
}

export function loadSet(set: CaptureSet) {
  cache.set = set
  cache.ranges = null
  cache.params = null
  cache.stack = null
  cache.rates = null
  cache.depths = null
  cache.solved = null
  cache.analysis = null
  cache.residual = null
}

/**
 * Runs (once per set) the expensive part — depth search and layer solve — then
 * rebuilds the derived maps whenever the ranges or the held-out view change.
 */
export function analyse(key: string, params: AnalysisParams, ranges: Ranges): LayerResult {
  if (!cache.set) throw new Error('尚未载入照片')
  cache.ranges = ranges
  const sameSolve = cache.params !== null
    && params.anchorView === cache.params.anchorView
    && params.includeSurface === cache.params.includeSurface
  if (!sameSolve) {
    const start = performance.now()
    const scale = Math.min(1, analysisWidth / Math.max(1, cache.set.width))
    const stack = buildStack(cache.set, params.anchorView, scale)
    const fitted = stack.cameras.map((_, i) => i).filter(i => i !== params.holdoutView)
    const peel = peelDepths(stack, fitted, ['transmission', 'reflection', 'surface'], 2)
    const rates: Record<LayerRole, number> = {
      transmission: peel.depths.find(d => d.role === 'transmission')?.rate ?? 0,
      reflection: peel.depths.find(d => d.role === 'reflection')?.rate ?? 0,
      surface: peel.depths.find(d => d.role === 'surface')?.rate ?? 0,
    }
    const solved = solveLayers({ stack, views: fitted, rates, hasSurface: params.includeSurface && surfaceDistinct(peel.depths, stack), iterations: 6 })
    const analysis = analyseLayers(solved, stack, params.includeSurface)
    const residual = mixtureResidual(stack, solved, rates, fitted, params.includeSurface)
    cache.stack = stack
    cache.rates = rates
    cache.depths = peel.depths
    cache.solved = solved
    cache.analysis = analysis
    cache.residual = residual
    cache.solvedMs = Math.round(performance.now() - start)
    cache.params = params
  }
  return buildResult(key, params, ranges)
}

function buildResult(key: string, params: AnalysisParams, ranges: Ranges): LayerResult {
  const stack = cache.stack!
  const solved = cache.solved!
  const analysis = cache.analysis!
  const rates = cache.rates!
  const { width, height } = stack
  const n = width * height
  const hasSurface = params.includeSurface && surfaceDistinct(cache.depths ?? [], stack)
  const holdout = params.holdoutView
  const valObserved = stack.views[holdout].luma.slice()
  const valPredicted = predictView(solved, stack, holdout, rates, hasSurface)
  const valBrightness = new Float32Array(n)
  const valEdge = new Float32Array(n)
  const predEdges = edgesOf(valPredicted, width, height)
  const obsEdges = edgesOf(valObserved, width, height)
  let sumBrightness = 0
  let sumEdge = 0
  let countB = 0
  let countE = 0
  let insideB = 0
  let insideE = 0
  const brightnessTolerance = Math.max(0.0035, linearNoise(ranges.noiseMax) * 3)
  const edgeTolerance = brightnessTolerance * 2.5
  for (let i = 0; i < n; i++) {
    const brightness = Number.isFinite(valPredicted[i]) ? Math.abs(valPredicted[i] - valObserved[i]) : NaN
    valBrightness[i] = brightness
    const edge = Math.abs(predEdges[i] - obsEdges[i])
    valEdge[i] = edge
    if (Number.isFinite(brightness)) {
      sumBrightness += brightness
      countB++
      if (brightness <= brightnessTolerance) insideB++
    }
    if (Number.isFinite(edge)) {
      sumEdge += edge
      countE++
      if (edge <= edgeTolerance) insideE++
    }
  }

  const share = new Float32Array(n)
  const ambiguity = new Float32Array(n)
  const verdict = new Uint8Array(n)
  const shareMin = Math.min(ranges.shareMin, ranges.shareMax)
  const shareMax = Math.max(ranges.shareMin, ranges.shareMax)
  const prior = (shareMin + shareMax) / 2
  const noiseFloor = linearNoise(Math.max(ranges.noiseMin, ranges.noiseMax))
  const fittedForDeterminacy = stack.cameras.map((_, i) => i).filter(i => i !== holdout)
  let clamped = 0
  let covered = 0
  let shareSum = 0
  let surfaceSum = 0
  for (let i = 0; i < n; i++) {
    const tL = analysis.transmissionLuma[i]
    const sL = analysis.reflectionLuma[i]
    const gL = analysis.surfaceLuma[i]
    const total = tL + sL
    if (solved.counts[i] < 5 || total + gL <= 1e-5) { verdict[i] = 4; continue }
    covered++
    const raw = total > 1e-4 ? Math.min(1, Math.max(0, sL / total)) : prior
    // The split is observable only where the two layer columns are not parallel
    // across the fitted views; that is a property of the solved planes themselves.
    const px = i % width
    const py = Math.floor(i / width)
    const determinacy = determinacyAt(stack, solved.layers, rates, fittedForDeterminacy, hasSurface, px, py, noiseFloor).value
    const surfaceShare = gL / Math.max(1e-5, total + gL)
    // Where the split is not determined, the measured share range supplies the prior.
    const notch = hasSurface ? Math.min(0.35, surfaceShare * 0.9) : 0
    const lo = Math.max(0, shareMin - notch)
    const hi = Math.min(1, shareMax + notch)
    const candidate = determinacy >= 0.3 ? raw : prior
    const used = Math.min(hi, Math.max(lo, candidate))
    if (Math.abs(used - candidate) > 1e-3) clamped++
    share[i] = used
    shareSum += used
    surfaceSum += gL
    ambiguity[i] = 1 - determinacy
    const residual = cache.residual![i]
    const holdoutError = Number.isFinite(valPredicted[i]) ? Math.abs(valPredicted[i] - valObserved[i]) : 0
    const uncoveredByResidual = residual > Math.max(noiseFloor * 3, 0.012)
    const uncoveredByHoldout = holdoutError > Math.max(noiseFloor * 3.5, 0.016) && determinacy >= 0.3
    if (uncoveredByResidual || uncoveredByHoldout) verdict[i] = 3
    else if (surfaceShare > 0.4) verdict[i] = 2
    else if (determinacy < 0.3) verdict[i] = 1
    else verdict[i] = 0
  }
  // Report the split that was actually used, keeping each layer's own chroma.
  const tLuma = analysis.transmissionLuma
  const sLuma = analysis.reflectionLuma
  const transmissionOut = new Float32Array(n * 3)
  const reflectionOut = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const total = tLuma[i] + sLuma[i]
    const targetT = total * (1 - share[i])
    const targetS = total * share[i]
    const tScale = tLuma[i] > 1e-6 ? targetT / tLuma[i] : 0
    const sScale = sLuma[i] > 1e-6 ? targetS / sLuma[i] : 0
    for (let c = 0; c < 3; c++) {
      transmissionOut[i * 3 + c] = solved.layers.transmission[i * 3 + c] * tScale
      reflectionOut[i * 3 + c] = solved.layers.reflection[i * 3 + c] * sScale
    }
  }

  const explanation = { meanBrightness: countB ? sumBrightness / countB : 0, meanEdge: countE ? sumEdge / countE : 0 }
  return {
    key, width, height,
    fit: {
      depths: cache.depths!,
      hasSurface,
      anchorView: params.anchorView,
      fittedViews: cache.stack!.cameras.map((_, i) => i).filter(i => i !== holdout),
      holdoutView: holdout,
      gains: stack.gains.slice(),
      residual: median(cache.residual!),
      scale: cache.stack!.width / Math.max(1, cache.set!.width),
      elapsedMs: cache.solvedMs,
    },
    transmission: transmissionOut,
    reflection: reflectionOut,
    surface: solved.layers.surface,
    transmissionLuma: tLuma,
    reflectionLuma: sLuma,
    surfaceLuma: analysis.surfaceLuma,
    share,
    ambiguity,
    verdict,
    clampedFraction: covered ? clamped / covered : 0,
    meanShare: covered ? shareSum / covered : 0,
    meanSurface: covered ? surfaceSum / covered : 0,
    valPredicted, valObserved, valBrightness, valEdge,
    brightnessTolerance,
    edgeTolerance,
    explainedBrightness: countB ? insideB / countB : 0,
    explainedEdge: countE ? insideE / countE : 0,
    ...explanation,
  }
}

/**
 * A third depth class only counts when its parallax is genuinely different from both
 * scene layers. A rate that lands on top of another means the fit has no separate
 * surface to remove — for example when the glass carries no paint, only glare.
 */
function surfaceDistinct(depths: readonly { role: string; rate: number }[], stack: Stack) {
  const surface = depths.find(d => d.role === 'surface')
  if (!surface) return false
  const others = depths.filter(d => d.role !== 'surface')
  if (!others.length) return false
  // The rate is px per camera step; across the 3x3 array the camera spans 2 steps,
  // so a rate gap of ~0.75 px/step moves the surface by >= 1.5 capture pixels.
  const minimum = 0.75 * (stack.width / Math.max(1, cache.set!.width))
  return others.every(other => Math.abs(other.rate - surface.rate) >= minimum)
}

/** Per-pixel median absolute luma error of the full three-layer model. */
function mixtureResidual(stack: Stack, solved: ReturnType<typeof solveLayers>,
  rates: Record<LayerRole, number>, fitted: readonly number[], hasSurface: boolean) {
  const { width, height } = stack
  const n = width * height
  const roles: LayerRole[] = hasSurface ? ['transmission', 'reflection', 'surface'] : ['transmission', 'reflection']
  const scratch = new Float32Array(3)
  const errors = new Float32Array(n * fitted.length)
  let perPixel = 0
  for (let i = 0; i < n; i++) {
    const x = i % width
    const y = Math.floor(i / width)
    for (const view of fitted) {
      const camera = stack.cameras[view]
      let value = 0
      let valid = true
      for (const role of roles) {
        if (!sampleLayer(solved.layers[role], width, height, x + camera.x * rates[role], y + camera.y * rates[role], scratch)) {
          valid = false
          break
        }
        value += luminance(scratch[0], scratch[1], scratch[2])
      }
      if (!valid) continue
      errors[perPixel++] = Math.abs(value / stack.gains[view] - stack.views[view].luma[i])
    }
  }
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const slice = errors.slice(i * fitted.length, i * fitted.length + fitted.length)
    slice.sort((a, b) => a - b)
    out[i] = slice[Math.floor(slice.length / 2)] || 0
  }
  return out
}

/**
 * Predicted luma edge of the held-out view at one pixel, rebuilt from the layers.
 * Sampled on a 3×3 neighbourhood so it matches the `edgesOf` central difference.
 */
function predictedEdge(solved: ReturnType<typeof solveLayers>, stack: Stack, rates: Record<LayerRole, number>,
  view: number, x: number, y: number, roles: LayerRole[], gain: number) {
  const camera = stack.cameras[view]
  const scratch = new Float32Array(3)
  const luma = (px: number, py: number) => {
    let value = 0
    for (const role of roles) {
      if (!sampleLayer(solved.layers[role], stack.width, stack.height, px + camera.x * rates[role], py + camera.y * rates[role], scratch)) return NaN
      value += luminance(scratch[0], scratch[1], scratch[2])
    }
    return value / gain
  }
  const left = luma(x - 1, y), right = luma(x + 1, y)
  const up = luma(x, y - 1), down = luma(x, y + 1)
  if (Number.isNaN(left) || Number.isNaN(right) || Number.isNaN(up) || Number.isNaN(down)) return NaN
  return Math.hypot(right - left, down - up)
}

function median(values: Float32Array) {
  const sorted = Array.from(values).sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

/** Per-view evidence for a picked point, to attribute errors to street or goods. */
export function evidenceFor(at: Point, holdoutView: number): Evidence {
  if (!cache.stack || !cache.solved || !cache.rates || !cache.analysis) throw new Error('分析尚未完成')
  const stack = cache.stack
  const solved = cache.solved
  const analysis = cache.analysis
  const rates = cache.rates
  const hasSurface = Boolean(cache.params?.includeSurface)
  const roles: LayerRole[] = hasSurface ? ['transmission', 'reflection', 'surface'] : ['transmission', 'reflection']
  const x = Math.round(at.x)
  const y = Math.round(at.y)
  const rows = { transmission: [], reflection: [], surface: [] } as Record<LayerRole, EvidenceRow[]>
  const scratch = new Float32Array(3)

  const nearest = Math.min(stack.width - 1, Math.max(0, y)) * stack.width + Math.min(stack.width - 1, Math.max(0, x))
  const index = nearest
  const total = analysis.transmissionLuma[index] + analysis.reflectionLuma[index]
  const fitted = stack.cameras.map((_, i) => i).filter(i => i !== holdoutView)
  const determinacy = determinacyAt(stack, solved.layers, rates, fitted, hasSurface, x, y, 5 / 255).value
  const surfaceShare = analysis.surfaceLuma[index] / Math.max(1e-5, total + analysis.surfaceLuma[index] + 1e-5)
  for (const [viewIndex, camera] of stack.cameras.entries()) {
    const gain = stack.gains[viewIndex]
    for (const role of roles) {
      const rate = rates[role]
      const px = at.x - camera.x * rate
      const py = at.y - camera.y * rate
      const holdout = viewIndex === holdoutView
      if (!sampleRgb(stack.views[viewIndex], px, py, scratch)) {
        rows[role].push({ view: viewIndex, camera, holdout, gain, sample: NaN, predicted: NaN, observed: NaN, residual: NaN, structure: 0 })
        continue
      }
      const sample = luminance(scratch[0], scratch[1], scratch[2]) / gain
      // Total observed at this view's own probe of the transmission layer; total
      // predicted by all layers at that same point. The per-layer residual is what
      // this layer would have to change for the view to agree, so an error that
      // belongs to the street layer shows up on the reflection row, not the goods row.
      const observed = stack.views[viewIndex].luma[Math.round(py) * stack.width + Math.round(px)]
      let predicted = 0
      let other = 0
      for (const each of roles) {
        if (!sampleLayer(solved.layers[each], stack.width, stack.height,
          x + camera.x * rates[each], y + camera.y * rates[each], scratch)) { predicted = NaN; break }
        const value = luminance(scratch[0], scratch[1], scratch[2]) / gain
        predicted += value
        if (each !== role) other += value
      }
      const ownEstimate = sample
      const ownFromModel = predicted - other
      rows[role].push({
        view: viewIndex, camera, holdout, gain, sample: ownEstimate, predicted: ownFromModel, observed,
        residual: Number.isNaN(predicted) ? NaN : predicted - observed, structure: gradientAt(stack.views[viewIndex], px, py),
      })
    }
  }
  // Same classification and share projection as the pixel map, so the evidence panel
  // and the shared map cannot disagree at the same coordinate.
  const covered = analysis.transmissionLuma[index] + analysis.reflectionLuma[index] + analysis.surfaceLuma[index] > 1e-5
  const verdict = (['independent', 'sum-only', 'surface', 'unexplained', 'uncovered'] as const)[
    !covered ? 4 : surfaceShare >= 0.4 ? 2 : determinacy >= 0.3 ? 0 : 1
  ]
  const ranges = cache.ranges ?? { shareMin: 0.25, shareMax: 0.65, noiseMin: 1, noiseMax: 5 }
  const rawShare = total > 1e-4 ? Math.min(1, Math.max(0, analysis.reflectionLuma[index] / total)) : 0
  const notch = hasSurface ? Math.min(0.35, surfaceShare * 0.9) : 0
  const lo = Math.max(0, Math.min(ranges.shareMin, ranges.shareMax) - notch)
  const hi = Math.min(1, Math.max(ranges.shareMin, ranges.shareMax) + notch)
  const displayedShare = Number.isFinite(rawShare) ? Math.min(hi, Math.max(lo, rawShare)) : (lo + hi) / 2

  // Held-out summary at this point: rebuild the held-out view from the layers and
  // compare its luma and its local edge with what the withheld photo actually shows.
  const hx = Math.round(at.x)
  const hy = Math.round(at.y)
  const holdoutCamera = stack.cameras[holdoutView]
  const holdScratch = new Float32Array(3)
  let predictedHold = 0
  let holdValid = true
  for (const role of roles) {
    if (!sampleLayer(solved.layers[role], stack.width, stack.height,
      hx + holdoutCamera.x * rates[role], hy + holdoutCamera.y * rates[role], holdScratch)) { holdValid = false; break }
    predictedHold += luminance(holdScratch[0], holdScratch[1], holdScratch[2])
  }
  predictedHold /= stack.gains[holdoutView]
  const observedHold = sampleRgb(stack.views[holdoutView], hx - holdoutCamera.x * rates.transmission, hy - holdoutCamera.y * rates.transmission, holdScratch)
    ? luminance(holdScratch[0], holdScratch[1], holdScratch[2]) / stack.gains[holdoutView] : NaN
  const predEdge = predictedEdge(solved, stack, rates, holdoutView, hx, hy, roles, stack.gains[holdoutView])
  const obsEdge = sampleRgb(stack.views[holdoutView], hx - holdoutCamera.x * rates.transmission, hy - holdoutCamera.y * rates.transmission, holdScratch)
    ? gradientAt(stack.views[holdoutView], hx - holdoutCamera.x * rates.transmission, hy - holdoutCamera.y * rates.transmission) : NaN
  const noiseFloor = linearNoise((cache.ranges ?? { noiseMax: 5 }).noiseMax)
  const brightnessError = holdValid && Number.isFinite(observedHold) ? Math.abs(predictedHold - observedHold) : NaN
  const edgeError = Number.isFinite(predEdge) && Number.isFinite(obsEdge) ? Math.abs(predEdge - obsEdge) : NaN
  const brightnessTol = Math.max(0.0035, noiseFloor * 3)
  const edgeTol = brightnessTol * 2.5

  return {
    at, verdict, share: displayedShare, determinacy,
    holdout: {
      view: holdoutView,
      observed: observedHold,
      predicted: predictedHold,
      brightnessError,
      edgeError,
      insideBrightness: Number.isFinite(brightnessError) && brightnessError <= brightnessTol,
      insideEdge: Number.isFinite(edgeError) && edgeError <= edgeTol,
    },
    rows,
  }
}

