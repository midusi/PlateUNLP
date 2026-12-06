import { type RefCallback, useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  clampViewport,
  fullViewport,
  isFullViewport,
  panBy,
  type XViewport,
  zoomAt,
} from "~/lib/x-viewport"

/** Sensibilidad de la rueda: `factor = exp(-deltaY * WHEEL_ZOOM_SENSITIVITY)`. */
const WHEEL_ZOOM_SENSITIVITY = 0.0025
/** Pixeles que equivale una "linea" de rueda cuando el navegador reporta `deltaMode = 1`. */
const WHEEL_LINE_HEIGHT = 16
/** Cuanto se tiene que mover el puntero para que sea un arrastre y no un click. */
const DRAG_THRESHOLD = 3

/**
 * Estado del rango de columnas visibles de un espectro.
 * `null` internamente significa vista completa, asi un cambio de `length`
 * (por ejemplo al redimensionar el recorte) no deja un rango desactualizado.
 */
export function useXViewport(length: number) {
  const [zoom, setZoom] = useState<XViewport | null>(null)

  const viewport = useMemo(
    () => (zoom ? clampViewport(zoom, length) : fullViewport(length)),
    [zoom, length],
  )
  const isZoomed = !isFullViewport(viewport, length)

  /**
   * Actualizacion funcional: varios eventos de rueda en un mismo frame (un
   * trackpad rapido) se componen entre si en vez de pisarse.
   */
  const updateViewport = useCallback(
    (update: (current: XViewport) => XViewport) =>
      setZoom((previous) => {
        const next = update(previous ? clampViewport(previous, length) : fullViewport(length))
        return isFullViewport(next, length) ? null : next
      }),
    [length],
  )
  const reset = useCallback(() => setZoom(null), [])

  return { viewport, isZoomed, length, updateViewport, reset }
}

export type XViewportController = ReturnType<typeof useXViewport>

interface GestureOptions {
  /**
   * Eje vertical, con `start` abajo. Suma Control + Shift + rueda para su zoom y
   * hace que el arrastre desplace en las dos direcciones.
   */
  y?: XViewportController
  /** `false` donde un doble click ya significa otra cosa (marcar puntos). */
  resetOnDoubleClick?: boolean
}

/**
 * Gestos sobre un elemento que muestra las columnas del viewport de punta a
 * punta: Control + rueda = zoom centrado en el cursor, arrastrar = desplazar y
 * doble clic = vista completa. La rueda sola no hace zoom, como en el
 * segmentador de la placa.
 *
 * Si dentro del elemento hay uno con `data-plot-area`, las posiciones se miden
 * sobre ese. Un arrastre no empieza sobre los elementos con `data-no-pan`.
 *
 * Los listeners son nativos porque `onWheel` de React es pasivo y no permite
 * `preventDefault`, y asi el scroll de la pagina se frena solo cuando la rueda
 * realmente hace zoom.
 * @returns Ref callback para pasarle al elemento.
 */
export function useViewportGestures<T extends HTMLElement | SVGElement>(
  x: XViewportController,
  { y, resetOnDoubleClick = true }: GestureOptions = {},
): RefCallback<T> {
  /** Ultimo estado, para que los listeners (registrados una sola vez) no queden desactualizados. */
  const latest = useRef({ x, y, resetOnDoubleClick })
  useEffect(() => {
    latest.current = { x, y, resetOnDoubleClick }
  })

  return useCallback((node: T | null) => {
    if (!node) return
    const element: HTMLElement | SVGElement = node
    const area = () =>
      (element.querySelector("[data-plot-area]") ?? element).getBoundingClientRect()
    const isZoomedIn = (controller?: XViewportController) =>
      !!controller && !isFullViewport(controller.viewport, controller.length)

    /** Zoom de un eje con el cursor en `cursor` (0 = inicio del eje, 1 = final). */
    const zoomWheel = (
      event: WheelEvent,
      { viewport, length, updateViewport }: XViewportController,
      delta: number,
      cursor: number,
    ) => {
      const factor = Math.exp(-delta * WHEEL_ZOOM_SENSITIVITY)
      /** Con la vista completa alejar no hace nada: se deja pasar el scroll de la pagina. */
      if (factor <= 1 && isFullViewport(viewport, length)) return
      event.preventDefault()
      updateViewport((current) => {
        const anchor = current.start + cursor * (current.end - current.start)
        return zoomAt(current, anchor, factor, length)
      })
    }

    const onWheel = (event: WheelEvent) => {
      const { x, y } = latest.current
      const rect = area()
      if (rect.width === 0 || rect.height === 0) return
      const lineScale = event.deltaMode === 1 ? WHEEL_LINE_HEIGHT : 1

      /** Va antes del gesto horizontal: con Shift, macOS entrega el delta en `deltaX`. */
      if (y && event.ctrlKey && event.shiftKey) {
        const delta = (event.deltaY || event.deltaX) * lineScale
        zoomWheel(event, y, delta, (rect.bottom - event.clientY) / rect.height)
        return
      }

      /** Gesto horizontal (trackpad): desplaza. */
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        if (!isZoomedIn(x)) return
        event.preventDefault()
        x.updateViewport((current) => {
          const span = current.end - current.start
          return panBy(current, ((event.deltaX * lineScale) / rect.width) * span, x.length)
        })
        return
      }

      /**
       * Sin Control la rueda es el scroll normal de la pagina: asi no se hace zoom
       * sin querer al recorrer las tarjetas. El pellizco del trackpad llega como
       * rueda con Control, asi que sigue funcionando.
       */
      if (!event.ctrlKey) return

      zoomWheel(event, x, event.deltaY * lineScale, (event.clientX - rect.left) / rect.width)
    }

    let drag: {
      pointerId: number
      startX: number
      startY: number
      startViewportX: XViewport
      startViewportY?: XViewport
      moved: boolean
    } | null = null
    /** El click que sigue a un arrastre no tiene que marcar un punto. */
    let suppressClick = false

    const onPointerDown = (event: PointerEvent) => {
      suppressClick = false
      if (event.button !== 0) return
      if ((event.target as Element).closest("[data-no-pan]")) return
      const { x, y } = latest.current
      if (!isZoomedIn(x) && !isZoomedIn(y)) return
      drag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startViewportX: x.viewport,
        startViewportY: y?.viewport,
        moved: false,
      }
    }
    const onPointerMove = (event: PointerEvent) => {
      if (!drag || drag.pointerId !== event.pointerId) return
      /** Se solto fuera del elemento antes de que se capturara el puntero. */
      if (event.buttons === 0) {
        drag = null
        return
      }
      const deltaX = event.clientX - drag.startX
      const deltaY = event.clientY - drag.startY
      if (!drag.moved) {
        if (Math.hypot(deltaX, deltaY) < DRAG_THRESHOLD) return
        drag.moved = true
        suppressClick = true
        element.setPointerCapture(event.pointerId)
      }
      const rect = area()
      if (rect.width === 0 || rect.height === 0) return
      const { x, y } = latest.current
      const { startViewportX, startViewportY } = drag
      const spanX = startViewportX.end - startViewportX.start
      x.updateViewport(() => panBy(startViewportX, (-deltaX / rect.width) * spanX, x.length))
      if (y && startViewportY) {
        const spanY = startViewportY.end - startViewportY.start
        y.updateViewport(() => panBy(startViewportY, (deltaY / rect.height) * spanY, y.length))
      }
    }
    const endDrag = (event: PointerEvent) => {
      if (!drag || drag.pointerId !== event.pointerId) return
      if (drag.moved) element.releasePointerCapture(event.pointerId)
      drag = null
    }
    const onClickCapture = (event: Event) => {
      if (!suppressClick) return
      suppressClick = false
      event.stopPropagation()
    }
    const onDoubleClick = () => {
      const { x, y, resetOnDoubleClick } = latest.current
      if (!resetOnDoubleClick) return
      x.reset()
      y?.reset()
    }

    element.addEventListener("wheel", onWheel as EventListener, { passive: false })
    element.addEventListener("pointerdown", onPointerDown as EventListener)
    element.addEventListener("pointermove", onPointerMove as EventListener)
    element.addEventListener("pointerup", endDrag as EventListener)
    element.addEventListener("pointercancel", endDrag as EventListener)
    element.addEventListener("click", onClickCapture, { capture: true })
    element.addEventListener("dblclick", onDoubleClick)
    return () => {
      element.removeEventListener("wheel", onWheel as EventListener)
      element.removeEventListener("pointerdown", onPointerDown as EventListener)
      element.removeEventListener("pointermove", onPointerMove as EventListener)
      element.removeEventListener("pointerup", endDrag as EventListener)
      element.removeEventListener("pointercancel", endDrag as EventListener)
      element.removeEventListener("click", onClickCapture, { capture: true })
      element.removeEventListener("dblclick", onDoubleClick)
    }
  }, [])
}
