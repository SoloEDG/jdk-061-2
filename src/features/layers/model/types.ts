import type { Point } from '../../../shared/lab.ts'

export type LayerRole = 'transmission' | 'reflection' | 'surface'

export const orderedRoles = ['transmission', 'reflection', 'surface'] as const

export const roleLabel: Record<LayerRole, string> = {
  transmission: '透射层 · 窗内货品',
  reflection: '反射层 · 街面倒影',
  surface: '表面层 · 玻璃油彩',
}

export const roleShort: Record<LayerRole, string> = {
  transmission: '透射',
  reflection: '反射',
  surface: '表面',
}

/** Measurable ranges supplied by the operator; analysis is judged against them. */
export type Ranges = Readonly<{
  /** Plausible share of scene light that comes from the reflected street, 0..1. */
  shareMin: number
  shareMax: number
  /** Plausible sensor noise in sRGB code values (0..255). */
  noiseMin: number
  noiseMax: number
}>

export const defaultRanges: Ranges = { shareMin: 0.25, shareMax: 0.65, noiseMin: 1, noiseMax: 5 }

export type DepthEstimate = Readonly<{
  role: LayerRole
  /** Scalar parallax: pixel displacement per unit camera offset, applied to both axes. */
  rate: number
  /** Sharpness gained by registering at this rate instead of leaving the views flat. */
  strength: number
  /** Share of textured points that keep structure at this parallax. */
  support: number
}>

export type LayerFit = Readonly<{
  depths: readonly DepthEstimate[]
  hasSurface: boolean
  anchorView: number
  fittedViews: readonly number[]
  holdoutView: number
  gains: readonly number[]
  /** Median absolute luma residual of the full mixture over the fitted views. */
  residual: number
  /** Analysis resolution as a fraction of the capture resolution. */
  scale: number
  elapsedMs: number
}>

export type Verdict = 'independent' | 'sum-only' | 'surface' | 'unexplained' | 'uncovered'

export const verdictOrder = ['independent', 'sum-only', 'surface', 'unexplained', 'uncovered'] as const

export const verdictLabel: Record<Verdict, string> = {
  independent: '两层可独立分开',
  'sum-only': '仅两层总亮度可确定',
  surface: '表面油彩主导',
  unexplained: '两层未能解释',
  uncovered: '视野未覆盖',
}

export const verdictColor: Record<Verdict, readonly [number, number, number]> = {
  independent: [64, 198, 162],
  'sum-only': [232, 170, 66],
  surface: [196, 124, 206],
  unexplained: [226, 92, 100],
  uncovered: [96, 92, 108],
}

/** One analysed capture set, stored at analysis resolution. */
export type LayerResult = Readonly<{
  key: string
  width: number
  height: number
  fit: LayerFit
  /** Additive linear-light RGB contributions in the anchor frame, 3 floats / px. */
  transmission: Float32Array
  reflection: Float32Array
  surface: Float32Array
  transmissionLuma: Float32Array
  reflectionLuma: Float32Array
  surfaceLuma: Float32Array
  /** Estimated local reflection share, reflection / (transmission + reflection). */
  share: Float32Array
  /** 0 = the split is pinned down, 1 = only the two-layer total is. */
  ambiguity: Float32Array
  verdict: Uint8Array
  /** Fraction of pixels where the asked share range moved the split. */
  clampedFraction: number
  meanShare: number
  meanSurface: number
  /** Held-out view prediction and observation, in the holdout view's own grid. */
  valPredicted: Float32Array
  valObserved: Float32Array
  valBrightness: Float32Array
  valEdge: Float32Array
  brightnessTolerance: number
  edgeTolerance: number
  /** Fraction of holdout pixels inside the brightness / edge tolerance. */
  explainedBrightness: number
  explainedEdge: number
}>

export type AnalysisParams = Readonly<{
  anchorView: number
  holdoutView: number
  includeSurface: boolean
}>

export type WorkerInput =
  | { kind: 'load'; set: import('../../../shared/lab.ts').CaptureSet }
  | { kind: 'analyse'; key: string; params: AnalysisParams; ranges: Ranges }
  | { kind: 'ranges'; key: string; ranges: Ranges }

export type WorkerOutput =
  | { kind: 'result'; result: LayerResult }
  | { kind: 'failure'; key: string; message: string }

export type EvidenceRow = Readonly<{
  view: number
  camera: Point
  holdout: boolean
  gain: number
  /** Linear luma this view contributes for the layer at the picked point. */
  sample: number
  /** Full mixture predicted at that view pixel. */
  predicted: number
  /** Measured linear luma at that view pixel. */
  observed: number
  residual: number
  /** Local gradient magnitude at the layer's probe coordinate. */
  structure: number
}>

export type Evidence = Readonly<{
  at: Point
  verdict: Verdict
  share: number
  /** 0..1 confidence that the two layers are separately determined here. */
  determinacy: number
  /** Held-out photo, rebuilt from the layers at this point, vs what it actually shows. */
  holdout: Readonly<{
    view: number
    observed: number
    predicted: number
    brightnessError: number
    edgeError: number
    insideBrightness: boolean
    insideEdge: boolean
  }>
  rows: Readonly<Record<LayerRole, readonly EvidenceRow[]>>
}>
