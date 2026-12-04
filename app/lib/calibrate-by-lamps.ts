import { CustomError } from "~/lib/utils"
import type { Point } from "~/types/Point"

export type PixelToWavelength = (pixel: number) => number

/**
 * Ajusta una funcion pixel -> longitud de onda por lampara y las combina en la de la ciencia: el
 * promedio de lo que asignan las lamparas que tienen puntos suficientes. `materialPoints` es comun a
 * todas y se empareja por indice.
 */
export function calibrateByLamps(
  lampPoints: Point[][],
  materialPoints: Point[],
  fit: (x: number[], y: number[]) => PixelToWavelength,
): { lamps: (PixelToWavelength | CustomError)[]; combined: PixelToWavelength | CustomError } {
  const attempt = (points: Point[]) => {
    const length = Math.min(points.length, materialPoints.length)
    try {
      return fit(
        points.slice(0, length).map((point) => point.x),
        materialPoints.slice(0, length).map((point) => point.x),
      )
    } catch (error) {
      if (error instanceof CustomError) return error
      throw error
    }
  }

  const lamps = lampPoints.map(attempt)
  const fitted = lamps.filter((lamp): lamp is PixelToWavelength => typeof lamp === "function")
  if (fitted.length === 0) return { lamps, combined: lamps[0] ?? attempt([]) }

  return {
    lamps,
    combined: (pixel) => fitted.reduce((sum, lamp) => sum + lamp(pixel), 0) / fitted.length,
  }
}
