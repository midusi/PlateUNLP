import { type AnyFormApi, useStore } from "@tanstack/react-form"
import { useCallback, useEffect, useRef, useState } from "react"
import { notifyError } from "~/lib/notifications"

export type SaveStatus = "invalid" | "failed" | "saving" | "saved"

const DEBOUNCE_MS = 500

/**
 * Autoguardado de un formulario a partir de sus valores, sin reponerlos despues de guardar.
 *
 * - Se guarda de a un pedido por vez: lo que se escriba mientras hay uno en curso se guarda al
 *   terminar, sin que la respuesta pise lo que hay en pantalla.
 * - No depende de los `listeners` del formulario, que no se disparan con `form.setFieldValue`.
 * - El temporizador no se cancela al desmontar, para no perder el ultimo cambio si se navega
 *   enseguida. Por eso la ruta tiene que remontar la pantalla cuando cambia de registro
 *   (`remountDeps`).
 */
export function useAutosave<T>(
  form: { store: AnyFormApi["store"]; state: { values: T } },
  save: (values: T) => Promise<void>,
  errorTitle: string,
) {
  const values = useStore(form.store, (state) => state.values as T)
  const isValid = useStore(form.store, (state) => state.isValid as boolean)

  /** Ultimos valores que llegaron a la base */
  const [savedValues, setSavedValues] = useState(() => JSON.stringify(form.state.values))
  const [isSaving, setIsSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)

  const saved = useRef(savedValues)
  const saving = useRef(false)
  const saveRef = useRef(save)
  saveRef.current = save
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const flush = useCallback(async () => {
    // El guardado en curso toma los valores nuevos al terminar
    if (saving.current) return
    saving.current = true
    setIsSaving(true)
    setSaveFailed(false)
    try {
      while (form.store.state.isValid) {
        const next = form.store.state.values as T
        const serialized = JSON.stringify(next)
        if (serialized === saved.current) break
        await saveRef.current(next)
        saved.current = serialized
        setSavedValues(serialized)
      }
    } catch (error) {
      setSaveFailed(true)
      notifyError(errorTitle, error)
    } finally {
      saving.current = false
      setIsSaving(false)
    }
  }, [form.store, errorTitle])

  useEffect(() => {
    clearTimeout(timer.current)
    if (JSON.stringify(values) === saved.current) return
    timer.current = setTimeout(flush, DEBOUNCE_MS)
  }, [values, flush])

  let status: SaveStatus = "saving"
  if (!isValid) status = "invalid"
  else if (!isSaving && JSON.stringify(values) === savedValues) status = "saved"
  else if (!isSaving && saveFailed) status = "failed"

  return { status, isSaving }
}
