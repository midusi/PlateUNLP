/** Ancho aproximado de un caracter de las etiquetas (11px). */
const CHAR_WIDTH = 6
const LABEL_GAP = 4
/** Aire horizontal total dentro de la etiqueta. */
const LABEL_PADDING = 8

export interface LabelPlacement {
  text: string
  width: number
  /** Centro de la etiqueta. */
  x: number
  /** 0 = arriba del trazado, 1 = debajo de la anterior. */
  row: 0 | 1
}

/**
 * Ubica las etiquetas de las marcas en dos filas para que no se superpongan. Si no entra
 * completa en ninguna, queda solo el numero (`#n`).
 * @returns Una ubicacion por marca, en el mismo orden recibido.
 */
export function placeMarkLabels(
  marks: { x: number; label: string; index: number }[],
  width: number,
): LabelPlacement[] {
  const rightEdge = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY]
  const placements = new Array<LabelPlacement>(marks.length)
  const byPosition = marks.map((_, i) => i).sort((a, b) => marks[a].x - marks[b].x)

  for (const i of byPosition) {
    const mark = marks[i]
    const place = (text: string, row: 0 | 1) => {
      const half = (text.length * CHAR_WIDTH + LABEL_PADDING) / 2
      const x = Math.min(Math.max(mark.x, half), Math.max(width - half, half))
      return { text, width: half * 2, x, row, left: x - half, right: x + half }
    }
    const fits = (candidate: { left: number; row: 0 | 1 }) =>
      candidate.left >= rightEdge[candidate.row] + LABEL_GAP

    const full = [place(mark.label, 0), place(mark.label, 1)].find(fits)
    const chosen = full ?? place(`#${mark.index}`, rightEdge[0] <= rightEdge[1] ? 0 : 1)
    rightEdge[chosen.row] = chosen.right
    placements[i] = { text: chosen.text, width: chosen.width, x: chosen.x, row: chosen.row }
  }

  return placements
}
