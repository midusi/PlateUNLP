import { useMemo } from "react"
import { maxBy } from "~/lib/array-stats"
import { notifyError } from "~/lib/notifications"
import { CustomError } from "~/lib/utils"
import { peakFinder } from "../../-utils/peak-finder"
import { isTaken } from "../-utils/spectrum-marks"
import { SpectrumPlot, type useSpectrumZoom } from "./SpectrumPlot"

const TAKEN_PEAK = "Another mark is already on that peak"

interface EmpiricalSpectrumProps {
  data: {
    pixel: number
    intensity: number
  }[]
  pixelToWavelengthFunction: CustomError | ((value: number) => number)
  /** Ultimo pixel del eje X, el mismo en todos los graficos que comparten zoom. */
  lastPixel: number
  zoom: ReturnType<typeof useSpectrumZoom>
  /** Marcas editables. Sin esto el grafico es de solo lectura (espectro de ciencia). */
  marks?: {
    points: { x: number; y: number }[]
    onChange: (points: { x: number; y: number }[]) => void
    onDeleteIndex: (index: number) => void
  }
}

export function EmpiricalSpectrum({
  data,
  pixelToWavelengthFunction,
  lastPixel,
  zoom,
  marks,
}: EmpiricalSpectrumProps) {
  const toWavelength =
    pixelToWavelengthFunction instanceof CustomError ? null : pixelToWavelengthFunction

  const series = useMemo(
    () => [
      {
        key: "empirical",
        color: "#185fa5",
        points: data.map((p) => ({ x: p.pixel, y: p.intensity })),
      },
    ],
    [data],
  )
  const yMax = useMemo(() => maxBy(data, (p) => p.intensity) ?? 0, [data])

  /** Ajusta `x` al pico mas cercano. Lo usan el clic y el arrastre, para que queden igual de ajustados. */
  function snapToPeak(x: number, visibleFraction: number) {
    return peakFinder(
      data.map((d) => ({ wavelength: d.pixel, intensity: d.intensity })),
      x,
      /** Se achica con el zoom, pero sin dejar de alcanzar las columnas vecinas. */
      Math.max(0.002 * visibleFraction, Math.min(0.002, 1.5 / data.length)),
    ).wavelength
  }

  function handlePick(x: number, visibleFraction: number, reach: number) {
    if (!marks || data.length === 0) return
    const peak = snapToPeak(x, visibleFraction)
    if (isTaken(marks.points, peak, undefined, reach)) {
      return notifyError(TAKEN_PEAK, "No mark was added.")
    }
    marks.onChange([...marks.points, { x: peak, y: 0 }])
  }

  /** Solo cambia `x` de la linea; su par en `materialPoints` no se toca. */
  function setMarkX(index: number, x: number) {
    if (!marks) return
    marks.onChange(marks.points.map((point, i) => (i === index ? { ...point, x } : point)))
  }

  /**
   * Al soltar se ajusta al pico. Si se solto encima de otra marca, o el pico queda encima de una,
   * vuelve a donde estaba: ajustar primero la corria a un pico vecino.
   */
  function handleMoveEnd(
    index: number,
    x: number,
    visibleFraction: number,
    reach: number,
    startX: number,
  ) {
    if (!marks || data.length === 0) return
    const peak = snapToPeak(x, visibleFraction)
    const onAnother = [x, peak].some((value) => isTaken(marks.points, value, index, reach))
    if (!onAnother) return setMarkX(index, peak)
    setMarkX(index, startX)
    notifyError(TAKEN_PEAK, "The mark went back to where it was.")
  }

  return (
    <div>
      <SpectrumPlot
        ariaLabel="Empirical Spectrum"
        series={series}
        xDomain={[0, lastPixel]}
        zoom={zoom}
        yMax={yMax}
        unit={toWavelength ? "Å" : "px"}
        xTickFormat={(pixel) => (toWavelength ? toWavelength(pixel) : pixel).toFixed(0)}
        marks={marks?.points.map((point, index) => ({
          index,
          x: point.x,
          label: toWavelength ? `#${index}: ${toWavelength(point.x).toFixed(0)}Å` : `#${index}`,
        }))}
        onPick={marks && handlePick}
        onDeleteMark={marks?.onDeleteIndex}
        onMoveMark={marks && setMarkX}
        onMoveMarkEnd={marks && handleMoveEnd}
      />
      {pixelToWavelengthFunction instanceof CustomError && (
        <p className="text-center text-red-600 text-xs">{pixelToWavelengthFunction.message}</p>
      )}
    </div>
  )
}
