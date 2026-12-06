import { useMemo } from "react"
import { maxBy } from "~/lib/array-stats"
import { CustomError } from "~/lib/utils"
import { peakFinder } from "../../-utils/peak-finder"
import { SpectrumPlot } from "./SpectrumPlot"

interface EmpiricalSpectrumProps {
  data: {
    pixel: number
    intensity: number
  }[]
  pixelToWavelengthFunction: CustomError | ((value: number) => number)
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

  function handlePick(x: number) {
    if (!marks || data.length === 0) return
    const peak = peakFinder(
      data.map((d) => ({ wavelength: d.pixel, intensity: d.intensity })),
      x,
      0.002,
    )
    marks.onChange([...marks.points, { x: peak.wavelength, y: 0 }])
  }

  return (
    <div>
      <SpectrumPlot
        ariaLabel="Empirical Spectrum"
        series={series}
        xDomain={[0, data.length - 1]}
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
      />
      {pixelToWavelengthFunction instanceof CustomError && (
        <p className="text-center text-red-600 text-xs">{pixelToWavelengthFunction.message}</p>
      )}
    </div>
  )
}
