import { calibrateByLamps } from "~/lib/calibrate-by-lamps"
import type { CustomError } from "~/lib/utils"
import type { Point } from "~/types/Point"

export interface InferenceOption {
  id: number
  name: string
  funct: (x: number[], y: number[], degree?: number) => (value: number) => number
  needDegree: boolean
}

/**
 * Guarda en el store la funcion de la ciencia (promedio de las lamparas) y devuelve la de cada
 * lampara.
 */
export function updateInferenceFuntionInStore(
  funtionOption: InferenceOption,
  deegre: number,
  lampPoints: Point[][],
  materialPoints: Point[],
  updateFunction: (arr: ((value: number) => number) | CustomError) => void,
) {
  const { lamps, combined } = calibrateByLamps(lampPoints, materialPoints, (x, y) =>
    funtionOption.funct(x, y, funtionOption.needDegree ? deegre : undefined),
  )
  updateFunction(combined)
  return lamps
}
