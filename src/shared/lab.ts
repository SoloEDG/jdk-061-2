export type Point = Readonly<{ x: number; y: number }>

export type Capture = Readonly<{
  id: string
  title: string
  camera: Point
  pixels: Uint8ClampedArray<ArrayBuffer>
  width: number
  height: number
  thumbnail: string
}>

export type CaptureSet = Readonly<{
  id: string
  name: string
  views: readonly Capture[]
  width: number
  height: number
}>

export type Optics = Readonly<{
  view: Point
  plane: number
  aperture: number
}>

export type FocusPick = Readonly<{
  at: Point
  plane: number
  confidence: number
}>

export type Composite = Readonly<{
  key: string
  pixels: Uint8ClampedArray<ArrayBuffer>
  width: number
  height: number
  sources: number
  coverage: number
}>
