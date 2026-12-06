import { calibrateByLamps, type PixelToWavelength } from "~/lib/calibrate-by-lamps"
import {
  CustomError,
  ErrorCodes,
  legendreAlgoritm,
  linearRegression,
  piecewiseLinearRegression,
} from "~/lib/utils"

type Point = { x: number; y: number }

/** Funciones de ajuste disponibles. `name` es el valor que se guarda en la base. */
export const inferenceOptions = [
  {
    name: "Linear regresion",
    label: "Linear regression",
    funct: linearRegression,
    needDegree: false,
  },
  {
    name: "Piece wise linear regression",
    label: "Piece wise linear regression",
    funct: piecewiseLinearRegression,
    needDegree: false,
  },
  {
    name: "Legendre",
    label: "Legendre",
    funct: legendreAlgoritm,
    needDegree: true,
  },
] satisfies {
  name: string
  label: string
  funct: (x: number[], y: number[], degree: number) => PixelToWavelength
  needDegree: boolean
}[]

/**
 * Ajusta la funcion pixel -> longitud de onda de cada lampara y la de la ciencia (promedio de
 * todas). Nunca lanza: lo que no se puede ajustar se devuelve como `CustomError`.
 */
export function fitCalibration({
  inferenceFunction,
  deegre,
  lampPoints,
  materialPoints,
}: {
  inferenceFunction: string
  deegre: number
  lampPoints: Point[][]
  materialPoints: Point[]
}): { lamps: (PixelToWavelength | CustomError)[]; combined: PixelToWavelength | CustomError } {
  try {
    const option = inferenceOptions.find((o) => o.name === inferenceFunction)
    if (!option) throw new Error(`Unknown inference function: ${inferenceFunction}`)
    return calibrateByLamps(lampPoints, materialPoints, (x, y) => option.funct(x, y, deegre))
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid calibration"
    return { lamps: [], combined: new CustomError(ErrorCodes.INSUFFICIENT_MATCHES, message) }
  }
}
