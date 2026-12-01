type Point = { x: number; y: number }
type LampOffset = { lampSpectrumId: string; offset: number }

/**
 * Espeja coordenadas X de puntos respecto al ancho del espectro.
 */
export function mirrorPointsX(points: Point[], spectrumLength: number): Point[] {
  const maxX = spectrumLength - 1
  return points.map((point) => ({
    ...point,
    x: maxX - point.x,
  }))
}

/**
 * Espeja desplazamientos horizontales (offset) para mantener consistencia tras invertir X.
 */
export function mirrorLampOffsets(offsets: LampOffset[]): LampOffset[] {
  return offsets.map((o) => ({
    ...o,
    offset: -o.offset,
  }))
}

/**
 * Invierte señal 1D en eje X.
 */
export function mirrorIntensityArr(intensityArr: number[]): number[] {
  return [...intensityArr].reverse()
}
