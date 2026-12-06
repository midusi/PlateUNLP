import { useRef, useState } from "react"
import { Button } from "~/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "~/components/ui/field"
import { useAppForm } from "~/hooks/use-app-form"
import { notifyError, notifySucces } from "~/lib/notifications"
import { createLoadLampFormSchema } from "~/types/load-lamp-form-schema"
import { addMaterial } from "../-actions/add-material"
import { parseLampFile } from "../-utils/parse-lamp-file"

interface LoadLampFileModalProps {
  onSucces: (newMaterial: string) => void
  onClose: () => void
  actualLampsNamesList: string[]
}

async function validateLampFile(file: File): Promise<{ valid: boolean; error?: string }> {
  try {
    const text = await file.text()
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)

    const dataLines = /wavelength/i.test(lines[0] ?? "") ? lines.slice(1, 11) : lines.slice(0, 10)

    if (dataLines.length === 0) return { valid: false, error: "Invalid file format." }

    const lineRegex = /^\d+(\.\d+)?\s+-?\d+(\.\d+)?(\s+\S*[A-Za-z]\S*)?$/
    if (!dataLines.every((line) => lineRegex.test(line))) {
      return { valid: false, error: "Invalid file format." }
    }

    // Verificar valores negativos en Intensity
    const hasNegativeIntensity = dataLines.some((line) => {
      const parts = line.trim().split(/\s+/)
      if (parts.length >= 2) {
        const intensity = Number.parseFloat(parts[1])
        return !Number.isNaN(intensity) && intensity < 0
      }
      return false
    })

    if (hasNegativeIntensity) {
      return { valid: false, error: "Intensity field values must be non-negative." }
    }

    return { valid: true }
  } catch {
    return { valid: false, error: "Invalid file format." }
  }
}

export function LoadLampFileModal({
  onClose,
  onSucces,
  actualLampsNamesList,
}: LoadLampFileModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [fileFormatError, setFileFormatError] = useState<string | null>(null)

  const LoadLampFormSchema = createLoadLampFormSchema(actualLampsNamesList)
  const form = useAppForm({
    defaultValues: {
      name: "",
      file: new File([], ""),
    },
    validators: { onChange: LoadLampFormSchema, onMount: LoadLampFormSchema },
    onSubmit: async ({ value }) => {
      try {
        const { name, file } = value

        const arr = await parseLampFile(file)

        const material = await addMaterial({ data: { name: name, arr: arr } })

        notifySucces("Lamp file loaded")
        onSucces(material.name)
      } catch (error) {
        notifyError("Failed to load new lamp file", error)
      }
    },
  })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Upload Lamp File</DialogTitle>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-4">
          <div className="rounded-md border border-gray-200 bg-gray-50 p-2 text-gray-600 text-xs">
            <p className="mb-1">Expected .dat format (whitespace-separated):</p>
            <code className="block whitespace-pre font-mono text-foreground">
              Wavelength Intensity Element{"\n"}3020.6391 182 FeI
            </code>
            <p>- Intensity field values must be non-negative</p>
            <p>
              <span className="font-bold">- Element is optional:</span> chemical element and
              ionization stage of each line (e.g. FeI). If present, the reference graph can color
              each element separately.
            </p>
          </div>
          <form.AppField name="name">{(field) => <field.TextField label="Name" />}</form.AppField>
          <form.Field name="file">
            {(field) => (
              <Field name={field.name}>
                <FieldLabel>Lamp file</FieldLabel>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".dat"
                  onChange={async (e) => {
                    const files = e.target.files
                    if (files && files.length > 0) {
                      const f = files[0]
                      const result = await validateLampFile(f)
                      if (result.valid) {
                        setFileFormatError(null)
                        field.handleChange(f)
                      } else {
                        setFileFormatError(result.error ?? "Invalid file format.")
                        field.handleChange(undefined as unknown as File)
                        if (fileInputRef.current) {
                          fileInputRef.current.value = ""
                        }
                      }
                    } else {
                      /** Dejar que Zod marque error */
                      setFileFormatError(null)
                      field.handleChange(undefined as unknown as File)
                    }
                  }}
                  className="w-full rounded-none border border-gray-300 p-1"
                />

                {fileFormatError && <FieldError>{fileFormatError}</FieldError>}
                {field.state.meta.errors[0] && (
                  <FieldError>{field.state.meta.errors[0].message}</FieldError>
                )}
              </Field>
            )}
          </form.Field>
        </div>
        <DialogFooter className="sm:justify-between">
          <form.Subscribe selector={(state) => [state.isValid, state.isSubmitting]}>
            {([isValid, isSubmitting]) => (
              <>
                <Button onClick={onClose} variant="outline" disabled={isSubmitting}>
                  Cancel
                </Button>
                <Button onClick={() => form.handleSubmit()} disabled={!isValid}>
                  {isSubmitting ? (
                    <span className="icon-[ph--spinner-bold] size-3 animate-spin" />
                  ) : (
                    <span>Save</span>
                  )}
                </Button>
              </>
            )}
          </form.Subscribe>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
