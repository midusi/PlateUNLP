import { useMeasure } from "@uidotdev/usehooks"
import { AxisBottom } from "@visx/axis"
import { curveLinear } from "@visx/curve"
import { localPoint } from "@visx/event"
import { GridColumns, GridRows } from "@visx/grid"
import { Group } from "@visx/group"
import { scaleLinear } from "@visx/scale"
import { AreaClosed, Bar, Line, LinePath } from "@visx/shape"
import { defaultStyles, TooltipWithBounds } from "@visx/tooltip"
import { useMemo, useState } from "react"
import { cn } from "~/lib/utils"
import { placeMarkLabels } from "../-utils/mark-labels"
import { DELETE_CURSOR } from "../-utils/spectrum-marks"

const HEIGHT = 122
/** El margen derecho deja lugar a la unidad del eje X. */
const MARGIN = { top: 0, right: 24, bottom: 18, left: 16 }
const PLOT_HEIGHT = HEIGHT - MARGIN.top - MARGIN.bottom
const LABEL_HEIGHT = 15
const LABEL_ROW_HEIGHT = 17

/** Colores de las marcas: oscuro donde la linea del espectro puede ser naranja o roja. */
const MARK_TONES = {
  coral: {
    line: "stroke-orange-700",
    box: "fill-orange-50 stroke-orange-300",
    text: "fill-orange-900",
  },
  dark: { line: "stroke-olive-900", box: "fill-white stroke-olive-400", text: "fill-olive-950" },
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
  /** Click sobre el area de trazado. Sin esto el grafico es de solo lectura. */
  onPick?: (x: number) => void
  onDeleteMark?: (index: number) => void
  /** Texto que acompaña al cursor; sin esto solo se dibuja la linea. */
  tooltipFormat?: (x: number) => string
  legend?: { label: string; color: string }[]
  markTone?: keyof typeof MARK_TONES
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
  tooltipFormat,
  legend = [],
  markTone = "coral",
}: SpectrumPlotProps) {
  const [measureRef, measured] = useMeasure<HTMLDivElement>()
  const width = measured.width ?? 0
  const plotWidth = Math.max(width - MARGIN.left - MARGIN.right, 0)
  /** Posicion del cursor sobre el area de trazado. */
  const [cursor, setCursor] = useState<number | null>(null)
  const [xMin, xMax] = xDomain

  const xScale = useMemo(
    () => scaleLinear({ range: [0, plotWidth], domain: [xMin, xMax] }),
    [plotWidth, xMin, xMax],
  )
  /** Con marcas editables se deja aire arriba para que las etiquetas no tapen los picos. */
  const headroom = onPick ? 1.35 : 1.1
  const yScale = useMemo(
    () => scaleLinear({ range: [PLOT_HEIGHT, 0], domain: [0, (yMax || 1) * headroom], nice: true }),
    [yMax, headroom],
  )
  const tone = MARK_TONES[markTone]

  const labels = placeMarkLabels(
    marks.map((mark) => ({ ...mark, x: xScale(mark.x) })),
    plotWidth,
  )

  function handleMove(event: React.TouchEvent<SVGRectElement> | React.MouseEvent<SVGRectElement>) {
    const point = localPoint(event)
    if (point) setCursor(point.x - MARGIN.left)
  }

  function handleClick(event: React.MouseEvent<SVGRectElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    onPick?.(xScale.invert(event.clientX - rect.left))
  }

  return (
    <div ref={measureRef} className="relative">
      <svg width={width} height={HEIGHT} role="img" aria-label={ariaLabel}>
        <Group top={MARGIN.top} left={MARGIN.left}>
          <rect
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
          {marks.map((mark) => {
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
                {onDeleteMark && (
                  // biome-ignore lint/a11y/useSemanticElements: dentro de un svg no hay <button>
                  <rect
                    x={x - 3}
                    y={0}
                    width={6}
                    height={PLOT_HEIGHT}
                    fill="transparent"
                    role="button"
                    tabIndex={0}
                    aria-label={`Delete point #${mark.index}`}
                    style={{ cursor: DELETE_CURSOR }}
                    onClick={(event) => {
                      event.stopPropagation()
                      onDeleteMark(mark.index)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") onDeleteMark(mark.index)
                    }}
                  >
                    <title>{`Delete ${mark.label}`}</title>
                  </rect>
                )}
              </g>
            )
          })}
          {/* Etiquetas aparte: al apuntar una se atenuan las demas */}
          <g className="group/labels">
            {marks.map((mark, i) => (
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
              </g>
            ))}
          </g>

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
        </Group>
      </svg>
      {/* Fuera del svg: con muchos elementos tapaba el espectro y el eje */}
      {legend.length > 0 && (
        <ul className="flex flex-wrap justify-end gap-x-3 gap-y-1 px-3 text-xs">
          {legend.map((item) => (
            <li key={item.label} className="flex items-center gap-1">
              <span className="size-3 rounded-xs" style={{ backgroundColor: item.color }} />
              {item.label}
            </li>
          ))}
        </ul>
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
