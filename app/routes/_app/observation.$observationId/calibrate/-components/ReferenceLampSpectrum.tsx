import { useMemo } from "react"
import { maxBy } from "~/lib/array-stats"
import { materialsPalette } from "~/lib/materials-palette"
import { clamp } from "~/lib/math"
import { notifyError } from "~/lib/notifications"
import { peakFinder } from "../../-utils/peak-finder"
import { isTaken } from "../-utils/spectrum-marks"
import { SpectrumPlot } from "./SpectrumPlot"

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

  function handlePick(x: number, visibleFraction: number) {
    if (inRange.length === 0) return
    /** El radio de ajuste al pico se achica con el zoom, para separar lineas juntas. */
    const peak = peakFinder(inRange, x, 0.01 * visibleFraction)
    if (isTaken(materialPoints, peak.wavelength)) {
      return notifyError("Another mark is already on that line", "No mark was added.")
    }
    setMaterialPoints([...materialPoints, { x: peak.wavelength, y: 0 }])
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
