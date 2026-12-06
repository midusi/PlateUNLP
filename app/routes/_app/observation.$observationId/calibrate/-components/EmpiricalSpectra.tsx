import { CardTitle } from "~/components/ui/card"
import type { PixelToWavelength } from "~/lib/calibrate-by-lamps"
import type { CustomError } from "~/lib/utils"
import { EmpiricalSpectrum } from "./EmpiricalSpectrum"
import { useSpectrumZoom, ZoomHomeButton } from "./SpectrumPlot"

type Point = { x: number; y: number }
type Signal = { pixel: number; intensity: number }[]

interface EmpiricalSpectraProps {
  lamps: { spectrumId: string; data: Signal; offset: number }[]
  science: Signal
  lampPoints: Point[][]
  setLampPoints: (points: Point[][]) => void
  onDeleteIndex: (index: number) => void
  functionForLamp: (index: number) => PixelToWavelength | CustomError
  scienceFunction: PixelToWavelength | CustomError
  /** Accion que acompaña al primer titulo (espejar). */
  action: React.ReactNode
}

/** Lamparas de comparacion, donde se marcan las lineas, y espectro de ciencia. */
export function EmpiricalSpectra({
  lamps,
  science,
  lampPoints,
  setLampPoints,
  onDeleteIndex,
  functionForLamp,
  scienceFunction,
  action,
}: EmpiricalSpectraProps) {
  /** Los tres tipos de pista comparten el eje en pixeles, y por eso tambien el zoom */
  const lastPixel = Math.max(science.length, ...lamps.map((lamp) => lamp.data.length), 1) - 1
  const zoom = useSpectrumZoom(lastPixel)
  const homeButton = <ZoomHomeButton zoom={zoom} />

  /** Sin huecos: marcar primero la lampara 2 dejaba un elemento indefinido y no se guardaba */
  function setPointsOfLamp(index: number, points: Point[]) {
    const next = Array.from(
      { length: Math.max(lampPoints.length, index + 1) },
      (_, i) => lampPoints[i] ?? [],
    )
    next[index] = points
    setLampPoints(next)
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-olive-200 px-3 py-2">
      {lamps.length === 0 && action}
      {lamps.map((lamp, index) => {
        const points = lampPoints[index] ?? []
        return (
          <section key={lamp.spectrumId}>
            <TrackHeader
              title={`Empirical Comparison Lamp ${index + 1}`}
              detail={`${points.length} ${points.length === 1 ? "point" : "points"}`}
              action={
                index === 0 && (
                  <>
                    {homeButton}
                    {action}
                  </>
                )
              }
            />
            <EmpiricalSpectrum
              data={lamp.data.map((point) => ({
                pixel: point.pixel + lamp.offset,
                intensity: point.intensity,
              }))}
              pixelToWavelengthFunction={functionForLamp(index)}
              lastPixel={lastPixel}
              zoom={zoom}
              marks={{
                points,
                onChange: (next) => setPointsOfLamp(index, next),
                onDeleteIndex,
              }}
            />
          </section>
        )
      })}

      <section className="border-olive-200 border-t pt-2">
        <TrackHeader
          title="Empirical Science Spectrum"
          detail="read-only"
          action={lamps.length === 0 && homeButton}
        />
        {science.length > 0 ? (
          <EmpiricalSpectrum
            data={science}
            pixelToWavelengthFunction={scienceFunction}
            lastPixel={lastPixel}
            zoom={zoom}
          />
        ) : (
          <p className="text-muted-foreground text-sm italic">
            This observation has no extracted science spectrum.
          </p>
        )}
      </section>
    </div>
  )
}

function TrackHeader({
  title,
  detail,
  action,
}: {
  title: string
  detail: string
  action?: React.ReactNode
}) {
  return (
    <div className="mb-1 flex min-h-7 items-center gap-2 px-4">
      <CardTitle className="mr-auto text-sm">{title}</CardTitle>
      <span className="text-muted-foreground text-xs">{detail}</span>
      {action}
    </div>
  )
}
