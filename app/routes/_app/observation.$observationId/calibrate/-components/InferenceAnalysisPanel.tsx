import { useEffect, useState } from "react"
import { Button } from "~/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card"
import { type CustomError, cn } from "~/lib/utils"
import { ErrorScatterGraph } from "./ErrorScatterGraph"
import { InferenceBoxGraph } from "./InferenceBoxGraph"

type Unit = "Å" | "km/s"

const UNITS: Unit[] = ["Å", "km/s"]
const OPEN_STORAGE_KEY = "plateunlp:inference-panel-open"

interface InferenceAnalysisPanelProps {
  pixelToWavelengthFunction: CustomError | ((value: number) => number)
  lampPoints: { x: number; y: number }[]
  materialPoints: { x: number; y: number }[]
  onDeleteIndex: (index: number) => void
}

/**
 * Graficos de analisis del ajuste. En pantallas anchas (lg) es una columna lateral
 * fija; en las angostas queda pegado al borde inferior, con los graficos lado a lado
 * a partir de sm y apilados por debajo. Se puede plegar: en lg queda como una pestaña
 * vertical y en las angostas solo la barra de titulo.
 */
export function InferenceAnalysisPanel({
  pixelToWavelengthFunction,
  lampPoints,
  materialPoints,
  onDeleteIndex,
}: InferenceAnalysisPanelProps) {
  const [unit, setUnit] = useState<Unit>("Å")
  /** Solo tiene efecto cuando los graficos estan apilados en pantallas angostas */
  const [errorGraphFirst, setErrorGraphFirst] = useState(false)
  /**
   * null hasta el montaje: el servidor no conoce el ancho ni la preferencia, asi que
   * el estado por defecto (abierto en lg, plegado debajo) se resuelve con CSS.
   */
  const [isOpen, setIsOpen] = useState<boolean | null>(null)
  const isCollapsed = isOpen === false

  useEffect(() => {
    let stored: string | null = null
    try {
      stored = localStorage.getItem(OPEN_STORAGE_KEY)
    } catch {}
    setIsOpen(stored ? stored === "true" : window.matchMedia("(min-width: 64rem)").matches)
  }, [])

  function handleToggle() {
    const next = !isOpen
    setIsOpen(next)
    try {
      localStorage.setItem(OPEN_STORAGE_KEY, String(next))
    } catch {}
  }

  const toggleLabel = isCollapsed ? "Expand inference analysis" : "Minimize inference analysis"

  return (
    <Card
      className={cn(
        "sticky bottom-0 z-20 gap-0 py-0 shadow-lg lg:top-2 lg:bottom-auto lg:shrink-0 lg:self-start",
        isCollapsed ? "lg:w-11" : "lg:w-[calc((100%-2rem)/3)]",
      )}
    >
      {/* El boton se mantiene en la misma posicion del arbol para no perder el foco al plegar */}
      <CardHeader
        className={cn(
          "flex flex-row items-center justify-between gap-2",
          isCollapsed ? "px-0" : "px-4 py-2",
          isOpen === true && "border-olive-200 border-b",
        )}
      >
        {!isCollapsed && (
          <CardTitle className="flex items-center gap-2 text-sm">
            <span className="icon-[ph--chart-line-bold] size-4 text-olive-500" />
            Inference analysis
          </CardTitle>
        )}
        <Button
          variant={isCollapsed ? "ghost" : "default"}
          size="icon"
          className={cn(
            isCollapsed
              ? "h-auto w-full justify-between px-4 py-2.5 lg:flex-col lg:justify-start lg:gap-3 lg:px-0 lg:py-2"
              : "size-8",
          )}
          onClick={handleToggle}
          disabled={isOpen === null}
          aria-expanded={!isCollapsed}
          aria-label={toggleLabel}
          title={toggleLabel}
        >
          {isCollapsed ? (
            <>
              <span className="flex items-center gap-2 font-bold text-olive-950 lg:order-last lg:[writing-mode:vertical-rl]">
                <span className="icon-[ph--chart-line-bold] size-4 text-olive-500" />
                Inference analysis
              </span>
              <span className="flex size-7 items-center justify-center rounded-sm bg-olive-950 text-white">
                <span className="icon-[ph--caret-double-up-bold] lg:icon-[ph--caret-double-left-bold] size-4" />
              </span>
            </>
          ) : (
            <span className="icon-[ph--caret-double-down-bold] lg:icon-[ph--caret-double-right-bold] size-4" />
          )}
        </Button>
      </CardHeader>
      {!isCollapsed && (
        <CardContent
          className={cn(
            "grid grid-cols-1 items-start gap-3 px-4 pt-2 pb-3 sm:grid-cols-2 lg:grid-cols-1",
            isOpen === null && "max-lg:hidden",
          )}
        >
          <div>
            <div className="flex h-7 items-center justify-center">
              <h2 className="font-bold text-olive-950 text-xs leading-tight">
                Xpixel Vs Wavelength
              </h2>
            </div>
            <InferenceBoxGraph
              pixelToWavelengthFunction={pixelToWavelengthFunction}
              lampPoints={lampPoints}
              materialPoints={materialPoints}
            />
          </div>
          <div className={cn(errorGraphFirst && "max-sm:order-first")}>
            <div className="flex h-7 items-center justify-between gap-2 sm:justify-center">
              <h2 className="font-bold text-olive-950 text-xs leading-tight">
                Graph of dispersion error
              </h2>
              <div className="flex items-center gap-1">
                <fieldset
                  aria-label="Error unit"
                  className="flex rounded-sm border border-olive-300 bg-olive-100 p-0.5"
                >
                  {UNITS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={unit === option}
                      onClick={() => setUnit(option)}
                      className={cn(
                        "cursor-pointer whitespace-nowrap rounded-xs px-1.5 font-semibold text-[11px] text-olive-500 leading-5",
                        unit === option && "bg-white text-olive-950 shadow-xs",
                      )}
                    >
                      {option}
                    </button>
                  ))}
                </fieldset>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-6 sm:hidden"
                  onClick={() => setErrorGraphFirst((prev) => !prev)}
                  aria-label={errorGraphFirst ? "Mover abajo" : "Mover arriba"}
                  title={errorGraphFirst ? "Mover abajo" : "Mover arriba"}
                >
                  <span
                    className={cn(
                      "size-3.5",
                      errorGraphFirst ? "icon-[ph--arrow-down-bold]" : "icon-[ph--arrow-up-bold]",
                    )}
                  />
                </Button>
              </div>
            </div>
            <ErrorScatterGraph
              pixelToWavelengthFunction={pixelToWavelengthFunction}
              lampPoints={lampPoints}
              materialPoints={materialPoints}
              unit={unit}
              onDeleteIndex={onDeleteIndex}
            />
          </div>
        </CardContent>
      )}
    </Card>
  )
}
