type Point = { x: number; y: number }

/** Par formado por la marca `index` de la lampara empirica y la del material de referencia. */
export interface CalibrationMatch {
  index: number
  pixel: number
  wavelength: number
}

/** Empareja las marcas por indice; las que todavia no tienen pareja se ignoran. */
export function pairMatches(lampPoints: Point[], materialPoints: Point[]): CalibrationMatch[] {
  return lampPoints.slice(0, materialPoints.length).map((point, index) => ({
    index,
    pixel: point.x,
    wavelength: materialPoints[index].x,
  }))
}

/** Cursor de los elementos que borran una marca al hacerles click. */
export const DELETE_CURSOR =
  "url('data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 height=%2216%22 width=%2216%22><text y=%2214%22 font-size=%2216%22 fill=%22red%22>✖</text></svg>') 8 8, not-allowed"
