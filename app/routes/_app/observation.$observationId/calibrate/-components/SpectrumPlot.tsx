import { useMeasure } from "@uidotdev/usehooks"
import { AxisBottom } from "@visx/axis"
import { curveLinear } from "@visx/curve"
import { localPoint } from "@visx/event"
import { GridColumns, GridRows } from "@visx/grid"
import { Group } from "@visx/group"
import { scaleLinear } from "@visx/scale"
import { AreaClosed, Bar, Line, LinePath } from "@visx/shape"
import { defaultStyles, TooltipWithBounds } from "@visx/tooltip"
import { useId, useMemo, useRef, useState } from "react"
import { Button } from "~/components/ui/button"
import { useViewportGestures, useXViewport } from "~/hooks/use-x-viewport"
import { cn } from "~/lib/utils"
import { placeMarkLabels } from "../-utils/mark-labels"
import { DELETE_CURSOR } from "../-utils/spectrum-marks"

const HEIGHT = 122
/** El margen derecho deja lugar a la unidad del eje X. */
const MARGIN = { top: 0, right: 24, bottom: 18, left: 16 }
const PLOT_HEIGHT = HEIGHT - MARGIN.top - MARGIN.bottom
const LABEL_HEIGHT = 15
const LABEL_ROW_HEIGHT = 17
/** El zoom vertical se guarda en milesimas del eje completo, asi no depende de la intensidad. */
const Y_UNITS = 1000
/** Un movimiento menor a esto (en px) entre pointerdown y pointerup es un clic, no un arrastre. */
const DRAG_THRESHOLD = 3
/** Medio ancho (en px) de la zona desde la que se agarra una marca. */
const MARK_REACH = 4

/** Colores de las marcas: oscuro donde la linea del espectro puede ser naranja o roja. */
const MARK_TONES = {
  coral: {
    line: "stroke-orange-700",
    box: "fill-orange-50 stroke-orange-300",
    text: "fill-orange-900",
  },
  dark: { line: "stroke-olive-900", box: "fill-white stroke-olive-400", text: "fill-olive-950" },
}

/** Zoom de un grafico, o de varios que comparten el eje X. */
export function useSpectrumZoom(xLength: number) {
  return { x: useXViewport(xLength), y: useXViewport(Y_UNITS) }
}

/** Vuelve a la vista completa. Siempre presente, para que nada se mueva al hacer zoom. */
export function ZoomHomeButton({ zoom }: { zoom: ReturnType<typeof useSpectrumZoom> }) {
  return (
    <Button
      variant="outline"
      size="icon"
      className="size-7"
      disabled={!zoom.x.isZoomed && !zoom.y.isZoomed}
      onClick={() => {
        zoom.x.reset()
        zoom.y.reset()
      }}
      aria-label="Reset zoom"
      title="Reset zoom"
    >
      <span className="icon-[ph--house-bold] size-4" />
    </Button>
  )
}

const tooltipStyles = {
  ...defaultStyles,
  background: "#3b6978",
  border: "1px solid white",
  color: "white",
}

export interface SpectrumSeries {
  key: string
  color: string
  points: { x: number; y: number }[]
}

export interface SpectrumMark {
  /** Posicion de la marca dentro de las que cargo el usuario. */
  index: number
  x: number
  label: string
}

interface SpectrumPlotProps {
  ariaLabel: string
  series: SpectrumSeries[]
  xDomain: [number, number]
  /** Maximo de intensidad; el eje llega un 10% mas arriba. */
  yMax: number
  /** Unidad del eje X, que se escribe a su derecha. */
  unit: string
  xTickFormat?: (value: number) => string
  marks?: SpectrumMark[]
  /**
   * Click sobre el area de trazado. Sin esto el grafico es de solo lectura.
   * `visibleFraction` es la parte del eje X que se esta viendo (1 sin zoom); `reach`, cuanto del eje
   * cubre la zona de agarre de una marca.
   */
  onPick?: (x: number, visibleFraction: number, reach: number) => void
  onDeleteMark?: (index: number) => void
  /** Mientras se arrastra una marca. `x` en unidades del eje X. */
  onMoveMark?: (index: number, x: number) => void
  /**
   * Al soltar tras un arrastre real (no tras un clic). `visibleFraction` y `reach` como en `onPick`;
   * `startX` es donde estaba la marca antes de arrastrarla.
   */
  onMoveMarkEnd?: (
    index: number,
    x: number,
    visibleFraction: number,
    reach: number,
    startX: number,
  ) => void
  /** Texto que acompaña al cursor; sin esto solo se dibuja la linea. */
  tooltipFormat?: (x: number) => string
  legend?: { label: string; color: string }[]
  markTone?: keyof typeof MARK_TONES
  /** Al cambiar (o al cambiar `xDomain`) se vuelve a la vista completa. Solo con zoom propio. */
  resetKey?: string
  /** Zoom compartido con otros graficos; su largo en X tiene que ser el de `xDomain`. */
  zoom?: ReturnType<typeof useSpectrumZoom>
}

/** Base comun de los graficos de espectro de la calibracion. */
export function SpectrumPlot({
  ariaLabel,
  series,
  xDomain,
  yMax,
  unit,
  xTickFormat,
  marks = [],
  onPick,
  onDeleteMark,
  onMoveMark,
  onMoveMarkEnd,
  tooltipFormat,
  legend = [],
  markTone = "coral",
  resetKey = "",
  zoom,
}: SpectrumPlotProps) {
  const [measureRef, measured] = useMeasure<HTMLDivElement>()
  const width = measured.width ?? 0
  const plotWidth = Math.max(width - MARGIN.left - MARGIN.right, 0)
  /** Posicion del cursor sobre el area de trazado. */
  const [cursor, setCursor] = useState<number | null>(null)
  const [xMin, xMax] = xDomain

  const ownZoom = useSpectrumZoom(xMax - xMin)
  const { x: xView, y: yView } = zoom ?? ownZoom
  const isZoomed = xView.isZoomed || yView.isZoomed
  const domainKey = `${xMin}|${xMax}|${resetKey}`
  const [lastDomainKey, setLastDomainKey] = useState(domainKey)
  if (lastDomainKey !== domainKey) {
    setLastDomainKey(domainKey)
    /** Solo el propio: no se puede cambiar el estado de otro componente al dibujar. */
    ownZoom.x.reset()
    ownZoom.y.reset()
  }
  /** Con marcas editables el doble click son dos puntos: se restablece desde el eje. */
  const gestureRef = useViewportGestures<SVGGElement>(xView, {
    y: yView,
    resetOnDoubleClick: !onPick,
  })
  /** Sobre el eje no hay marcas que cargar: ahi el doble click siempre restablece. */
  const axisRef = useViewportGestures<SVGGElement>(xView, { y: yView })
  const clipId = useId()

  const visibleMin = xMin + xView.viewport.start
  const visibleMax = xMin + xView.viewport.end
  const xScale = useMemo(
    () => scaleLinear({ range: [0, plotWidth], domain: [visibleMin, visibleMax] }),
    [plotWidth, visibleMin, visibleMax],
  )
  /** Con marcas editables se deja aire arriba para que las etiquetas no tapen los picos. */
  const headroom = onPick ? 1.35 : 1.1
  const yTop = scaleLinear({ domain: [0, (yMax || 1) * headroom], nice: true }).domain()[1]
  const { start: yStart, end: yEnd } = yView.viewport
  const yScale = useMemo(
    () =>
      scaleLinear({
        range: [PLOT_HEIGHT, 0],
        domain: [(yStart / Y_UNITS) * yTop, (yEnd / Y_UNITS) * yTop],
      }),
    [yStart, yEnd, yTop],
  )
  const tone = MARK_TONES[markTone]

  const visibleMarks = marks.filter((mark) => mark.x >= visibleMin && mark.x <= visibleMax)
  const labels = placeMarkLabels(
    visibleMarks.map((mark) => ({ ...mark, x: xScale(mark.x) })),
    plotWidth,
  )

  function handleMove(event: React.TouchEvent<SVGRectElement> | React.MouseEvent<SVGRectElement>) {
    const point = localPoint(event)
    if (point) setCursor(point.x - MARGIN.left)
  }

  /** Parte del eje X que se esta viendo (1 sin zoom). */
  function getVisibleFraction() {
    return (xView.viewport.end - xView.viewport.start) / xView.length
  }

  /** La zona de agarre de una marca, en unidades del eje X. */
  function getMarkReach() {
    return plotWidth === 0 ? 0 : (MARK_REACH * (visibleMax - visibleMin)) / plotWidth
  }

  function handleClick(event: React.MouseEvent<SVGRectElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    onPick?.(xScale.invert(event.clientX - rect.left), getVisibleFraction(), getMarkReach())
  }

  /** Arrastre en curso de una marca. */
  const drag = useRef<{
    index: number
    startClientX: number
    startX: number
    moved: boolean
  } | null>(null)

  /** Posicion de la marca arrastrada: el delta en px pasa a unidades del eje, conservando donde se la agarro. */
  function dragX(clientX: number) {
    const d = drag.current
    if (!d) return 0
    const perPixel = (visibleMax - visibleMin) / plotWidth
    const x = d.startX + (clientX - d.startClientX) * perPixel
    /** Se limita a lo visible: si la marca saliera del rango se desmontaria y se perderia la captura. */
    return Math.min(Math.max(x, visibleMin), visibleMax)
  }

  function handleMarkDown(event: React.PointerEvent<SVGRectElement>, mark: SpectrumMark) {
    if (event.button !== 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      index: mark.index,
      startClientX: event.clientX,
      startX: mark.x,
      moved: false,
    }
  }

  function handleMarkMove(event: React.PointerEvent<SVGRectElement>) {
    const d = drag.current
    if (!d || plotWidth === 0) return
    if (!d.moved && Math.abs(event.clientX - d.startClientX) < DRAG_THRESHOLD) return
    d.moved = true
    onMoveMark?.(d.index, dragX(event.clientX))
  }

  function handleMarkUp(event: React.PointerEvent<SVGRectElement>) {
    const d = drag.current
    if (!d) return
    const { index, moved, startX } = d
    const x = dragX(event.clientX)
    drag.current = null
    /** Sin movimiento real fue un clic: no se mueve nada. */
    if (moved) onMoveMarkEnd?.(index, x, getVisibleFraction(), getMarkReach(), startX)
  }

  function handleMarkCancel() {
    const d = drag.current
    drag.current = null
    /** Si el navegador cancela el gesto, la marca vuelve a donde estaba. */
    if (d?.moved) onMoveMark?.(d.index, d.startX)
  }

  return (
    <div ref={measureRef} className="relative">
      <svg width={width} height={HEIGHT} role="img" aria-label={ariaLabel}>
        <Group top={MARGIN.top} left={MARGIN.left}>
          <clipPath id={clipId}>
            <rect width={plotWidth} height={PLOT_HEIGHT} rx={6} />
          </clipPath>
          <g
            ref={gestureRef}
            className={cn("touch-pan-y select-none", isZoomed && !onPick && "cursor-grab")}
          >
            <rect
              data-plot-area
              x={0}
              y={0}
              width={plotWidth}
              height={PLOT_HEIGHT}
              rx={6}
              className="fill-olive-50 stroke-olive-200"
            />
            <GridColumns
              scale={xScale}
              width={plotWidth}
              height={PLOT_HEIGHT}
              className="[&_line]:stroke-olive-200"
            />
            <GridRows
              scale={yScale}
              width={plotWidth}
              height={PLOT_HEIGHT}
              className="[&_line]:stroke-olive-200"
            />
            <g clipPath={`url(#${clipId})`}>
              {series.map((item) => (
                <AreaClosed<{ x: number; y: number }>
                  key={`area-${item.key}`}
                  curve={curveLinear}
                  data={item.points}
                  x={(p) => xScale(p.x)}
                  y={(p) => yScale(p.y)}
                  yScale={yScale}
                  fill={item.color}
                  fillOpacity={0.12}
                />
              ))}
              {series.map((item) => (
                <LinePath<{ x: number; y: number }>
                  key={item.key}
                  curve={curveLinear}
                  data={item.points}
                  x={(p) => xScale(p.x)}
                  y={(p) => yScale(p.y)}
                  shapeRendering="geometricPrecision"
                  className="stroke-1"
                  stroke={item.color}
                />
              ))}
            </g>
            {/* Captura de eventos del mouse */}
            <Bar
              x={0}
              y={0}
              width={plotWidth}
              height={PLOT_HEIGHT}
              fill="transparent"
              className={cn(onPick && "cursor-crosshair")}
              onClick={onPick ? handleClick : undefined}
              onTouchStart={handleMove}
              onTouchMove={handleMove}
              onMouseMove={handleMove}
              onMouseLeave={() => setCursor(null)}
            />
            {/* Referencia visual de lo que se va a seleccionar */}
            {cursor !== null && (
              <Line
                from={{ x: cursor, y: 0 }}
                to={{ x: cursor, y: PLOT_HEIGHT }}
                stroke="#3B82F6"
                strokeWidth={2}
                pointerEvents="none"
                strokeDasharray="5,2"
              />
            )}
            {/* Marcas del usuario */}
            {visibleMarks.map((mark) => {
              const x = xScale(mark.x)
              return (
                <g key={`mark-${mark.index}`}>
                  <Line
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={PLOT_HEIGHT}
                    className={tone.line}
                    strokeWidth={1.5}
                    strokeDasharray="5,2"
                  />
                  {onMoveMark && (
                    <rect
                      data-no-pan
                      x={x - MARK_REACH}
                      y={0}
                      width={2 * MARK_REACH}
                      height={PLOT_HEIGHT}
                      fill="transparent"
                      className="cursor-ew-resize"
                      style={{ touchAction: "none" }}
                      onPointerDown={(event) => handleMarkDown(event, mark)}
                      onPointerMove={handleMarkMove}
                      onPointerUp={handleMarkUp}
                      onPointerCancel={handleMarkCancel}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <title>{`Drag to move ${mark.label}`}</title>
                    </rect>
                  )}
                </g>
              )
            })}
            {/* Etiquetas aparte: al apuntar una se atenuan las demas */}
            <g className="group/labels" data-no-pan>
              {visibleMarks.map((mark, i) => (
                <g
                  key={`label-${mark.index}`}
                  transform={`translate(${labels[i].x}, ${3 + labels[i].row * LABEL_ROW_HEIGHT})`}
                  className="select-text transition-opacity hover:opacity-100! group-hover/labels:opacity-30"
                >
                  <rect
                    x={-labels[i].width / 2}
                    width={labels[i].width}
                    height={LABEL_HEIGHT}
                    rx={LABEL_HEIGHT / 2}
                    className={tone.box}
                  />
                  <text
                    y={11}
                    textAnchor="middle"
                    fontSize="11"
                    fontFamily="Arial, sans-serif"
                    className={tone.text}
                  >
                    {labels[i].text}
                  </text>
                  {onDeleteMark && (
                    // biome-ignore lint/a11y/useSemanticElements: dentro de un svg no hay <button>
                    <g
                      role="button"
                      tabIndex={0}
                      aria-label={`Delete point #${mark.index}`}
                      transform={`translate(${labels[i].width / 2}, 0)`}
                      className="select-none outline-none"
                      style={{ cursor: DELETE_CURSOR }}
                      onClick={(event) => {
                        event.stopPropagation()
                        onDeleteMark(mark.index)
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") onDeleteMark(mark.index)
                      }}
                    >
                      <title>{`Delete ${mark.label}`}</title>
                      <circle r={9} fill="transparent" />
                      <circle r={6} className={tone.box} />
                      <path
                        d="M-2.5 -2.5L2.5 2.5M2.5 -2.5L-2.5 2.5"
                        className={tone.line}
                        fill="none"
                        strokeWidth={1.5}
                      />
                    </g>
                  )}
                </g>
              ))}
            </g>
          </g>

          {/* El doble click sobre el eje vuelve a la vista completa */}
          <g ref={axisRef} className="select-none">
            <rect y={PLOT_HEIGHT} width={plotWidth} height={MARGIN.bottom} fill="transparent" />
            <AxisBottom
              scale={xScale}
              top={PLOT_HEIGHT}
              hideAxisLine
              hideTicks
              tickLength={3}
              numTicks={Math.floor(plotWidth / 80)}
              tickFormat={xTickFormat && ((value) => xTickFormat(Number(value)))}
              tickLabelProps={() => ({
                className: "fill-olive-500",
                fontSize: 10,
                textAnchor: "middle",
              })}
            />
            <text
              x={plotWidth + MARGIN.right}
              y={PLOT_HEIGHT + 13}
              textAnchor="end"
              fontSize="10"
              className="fill-olive-500 font-semibold"
            >
              {unit}
            </text>
          </g>
        </Group>
      </svg>
      {/* Fuera del svg: con muchos elementos tapaba el espectro y el eje */}
      {(!zoom || legend.length > 0) && (
        <div className="flex items-center justify-end gap-3 px-3">
          {legend.length > 0 && (
            <ul className="flex flex-wrap justify-end gap-x-3 gap-y-1 text-xs">
              {legend.map((item) => (
                <li key={item.label} className="flex items-center gap-1">
                  <span className="size-3 rounded-xs" style={{ backgroundColor: item.color }} />
                  {item.label}
                </li>
              ))}
            </ul>
          )}
          {/* Con zoom compartido el boton lo pone quien lo comparte */}
          {!zoom && <ZoomHomeButton zoom={ownZoom} />}
        </div>
      )}
      {tooltipFormat && cursor !== null && (
        <TooltipWithBounds
          top={PLOT_HEIGHT / 10}
          left={cursor + MARGIN.left + 20}
          style={tooltipStyles}
        >
          {tooltipFormat(xScale.invert(cursor))}
        </TooltipWithBounds>
      )}
    </div>
  )
}
