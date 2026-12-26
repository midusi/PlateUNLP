import { CustomError, ErrorCodes } from "~/lib/utils"
import type { Point } from "~/types/Point"

export type PixelToWavelength = (pixel: number) => number

/**
 * Ajusta una funcion pixel -> longitud de onda por lampara y las combina en la de la ciencia: el
 * promedio de lo que asignan las lamparas que tienen puntos suficientes. `materialPoints` es comun a
 * todas y se empareja por indice. Si una lampara tiene dos marcas en el mismo pixel no hay ajuste
 * de la ciencia.
 */
export function calibrateByLamps(
  lampPoints: Point[][],
  materialPoints: Point[],
  fit: (x: number[], y: number[]) => PixelToWavelength,
): { lamps: (PixelToWavelength | CustomError)[]; combined: PixelToWavelength | CustomError } {
  const attempt = (points: Point[]) => {
    const length = Math.min(points.length, materialPoints.length)
    const pixels = points.slice(0, length).map((point) => point.x)
    const second = pixels.findIndex((pixel, i) => pixels.indexOf(pixel) !== i)
    if (second !== -1) {
      return new CustomError(
        ErrorCodes.REPEATED_PIXEL,
        `Marks #${pixels.indexOf(pixels[second])} and #${second} are on the same pixel.`,
      )
    }
    try {
      return fit(
        pixels,
        materialPoints.slice(0, length).map((point) => point.x),
      )
    } catch (error) {
      if (error instanceof CustomError) return error
      throw error
    }
  }

  const lamps = lampPoints.map(attempt)
  /** No se promedia con las demas: saldria una calibracion que parece buena. */
  const repeated = lamps.find(
    (lamp) => lamp instanceof CustomError && lamp.code === ErrorCodes.REPEATED_PIXEL,
  )
  if (repeated) return { lamps, combined: repeated }
  const fitted = lamps.filter((lamp): lamp is PixelToWavelength => typeof lamp === "function")
  if (fitted.length === 0) return { lamps, combined: lamps[0] ?? attempt([]) }

  return {
    lamps,
    combined: (pixel) => fitted.reduce((sum, lamp) => sum + lamp(pixel), 0) / fitted.length,
  }
}
