import { useMemo } from "react"
import { maxBy } from "~/lib/array-stats"
import { materialsPalette } from "~/lib/materials-palette"
import { clamp } from "~/lib/math"
import { notifyError } from "~/lib/notifications"
import { peakFinder } from "../../-utils/peak-finder"
import { isTaken } from "../-utils/spectrum-marks"
import { SpectrumPlot } from "./SpectrumPlot"

const TAKEN_LINE = "Another mark is already on that line"

type ReferenceLampSpectrumProps = {
  minWavelength: number
  maxWavelength: number
  material: string
  materialArr: {
    wavelength: number
    material: string
    intensity: number
  }[]
  onlyOneLine: boolean
  materialPoints: { x: number; y: number }[]
  setMaterialPoints: (arr: { x: number; y: number }[]) => void
  onDeleteIndex: (index: number) => void
}

export function ReferenceLampSpectrum({
  minWavelength,
  maxWavelength,
  material,
  materialArr,
  onlyOneLine,
  materialPoints,
  setMaterialPoints,
  onDeleteIndex,
}: ReferenceLampSpectrumProps) {
  /** Registros que entran en el rango seleccionado */
  const inRange = useMemo(
    () => materialArr.filter((p) => p.wavelength >= minWavelength && p.wavelength <= maxWavelength),
    [materialArr, minWavelength, maxWavelength],
  )

  /** Una linea por elemento, o una sola con todo el material */
  const lines = useMemo(() => {
    const labels = onlyOneLine ? [material] : [...new Set(materialArr.map((p) => p.material))]
    return labels.map((label, index) => ({
      label,
      key: label,
      color: materialsPalette[index % materialsPalette.length],
      points: inRange
        .filter((p) => onlyOneLine || p.material === label)
        .map((p) => ({ x: p.wavelength, y: p.intensity })),
    }))
  }, [materialArr, inRange, onlyOneLine, material])

  const yMax = useMemo(() => maxBy(materialArr, (p) => p.intensity) ?? 0, [materialArr])

  const marks = materialPoints
    .map((point, index) => ({
      index,
      x: point.x,
      label: `#${index}: ${point.x.toFixed(0)}Å`,
    }))
    .filter((mark) => mark.x >= minWavelength && mark.x <= maxWavelength)

  /** Ajusta `x` al pico mas cercano. Lo usan el clic y el arrastre, para que queden igual de ajustados. */
  function snapToPeak(x: number, visibleFraction: number) {
    /** El radio de ajuste al pico se achica con el zoom, para separar lineas juntas. */
    return peakFinder(inRange, x, 0.01 * visibleFraction).wavelength
  }

  function handlePick(x: number, visibleFraction: number, reach: number) {
    if (inRange.length === 0) return
    const peak = snapToPeak(x, visibleFraction)
    if (isTaken(materialPoints, peak, undefined, reach)) {
      return notifyError(TAKEN_LINE, "No mark was added.")
    }
    setMaterialPoints([...materialPoints, { x: peak, y: 0 }])
  }

  /** Solo cambia la longitud de onda; los pixeles marcados en las lamparas no se tocan. */
  function setMarkX(index: number, x: number) {
    setMaterialPoints(materialPoints.map((point, i) => (i === index ? { ...point, x } : point)))
  }

  /** Como en las lamparas empiricas: soltada encima de otra marca, vuelve a donde estaba. */
  function handleMoveEnd(
    index: number,
    x: number,
    visibleFraction: number,
    reach: number,
    startX: number,
  ) {
    if (inRange.length === 0) return setMarkX(index, startX)
    const peak = snapToPeak(x, visibleFraction)
    const onAnother = [x, peak].some((value) => isTaken(materialPoints, value, index, reach))
    if (!onAnother) return setMarkX(index, peak)
    setMarkX(index, startX)
    notifyError(TAKEN_LINE, "The mark went back to where it was.")
  }

  return (
    <SpectrumPlot
      ariaLabel="Lamp Spectrum"
      series={lines}
      xDomain={[minWavelength, maxWavelength]}
      yMax={yMax}
      unit="Å"
      marks={marks}
      onPick={handlePick}
      onDeleteMark={onDeleteIndex}
      onMoveMark={setMarkX}
      onMoveMarkEnd={handleMoveEnd}
      tooltipFormat={(x) =>
        inRange.length === 0
          ? "No data"
          : `${clamp(x, inRange[0].wavelength, inRange[inRange.length - 1].wavelength).toFixed(2)} Å`
      }
      legend={lines}
      markTone="dark"
      resetKey={material}
    />
  )
}
