import { useStore } from "@tanstack/react-form"
import { useRouter } from "@tanstack/react-router"
import { useState } from "react"
import type z from "zod"
import { Button } from "~/components/ui/button"
import { CardTitle } from "~/components/ui/card"
import { withForm } from "~/hooks/use-app-form"
import type { TeoricalSpectrumConfigSchema } from "~/types/calibrate"
import { LoadLampFileModal } from "../-components/LoadLampFileModal"
import { ReferenceLampRange } from "../-components/ReferenceLampRange"
import { ReferenceLampSpectrum } from "../-components/ReferenceLampSpectrum"
import { inferenceOptions } from "../-utils/inference"

export const CalibrationSettingsUI = withForm({
  /** Estos valores NO se usan en tiempo de ejecucion */
  defaultValues: {
    minWavelength: 0,
    maxWavelength: 2000,
    material: "Fe-Ne",
    onlyOneLine: true,
    inferenceFunction: "Linear regresion",
    deegre: 1,
    materialPoints: [{ x: 1, y: 2 }],
    lampPoints: [[{ x: 1, y: 2 }]],
    lampOffsets: [{ lampSpectrumId: "", offset: 0 }],
    CALNOTES: { value: "", isKnown: true },
  } as z.output<typeof TeoricalSpectrumConfigSchema>,
  props: {
    materialArr: [
      {
        wavelength: 1.0,
        material: "Fe",
        intensity: 1000,
      },
    ],
    materialsNamesList: ["Fe-Ne", "Fe-Ne-Ar"],
    onDeleteIndex: (_index: number) => {},
  },
  render: function Render({ form, materialArr, materialsNamesList, onDeleteIndex }) {
    const [isLoadLampModalOpen, setIsLoadLampModalOpen] = useState(false)
    const router = useRouter()

    const material = useStore(form.store, (s) => s.values.material)
    const onlyOneLine = useStore(form.store, (s) => s.values.onlyOneLine)
    const minWavelength = useStore(form.store, (s) => s.values.minWavelength)
    const maxWavelength = useStore(form.store, (s) => s.values.maxWavelength)
    const materialPoints = useStore(form.store, (s) => s.values.materialPoints)
    const inferenceFunction = useStore(form.store, (s) => s.values.inferenceFunction)
    const needsDegree =
      inferenceOptions.find((o) => o.name === inferenceFunction)?.needDegree ?? false

    return (
      <>
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          <div className="order-1 flex items-end gap-2 md:order-none">
            <form.AppField name="material">
              {(field) => (
                <field.SelectFieldSimple
                  label="Material"
                  options={materialsNamesList.map((v) => ({ label: v, value: v }))}
                  className="min-w-0 flex-1"
                />
              )}
            </form.AppField>
            <Button
              variant="outline"
              size="icon"
              onClick={() => setIsLoadLampModalOpen(true)}
              aria-label="Upload lamp file"
              title="Upload lamp file"
            >
              <span className="icon-[ph--file-plus] size-5" />
            </Button>
            {isLoadLampModalOpen && (
              <LoadLampFileModal
                onSucces={async (newMaterial) => {
                  setIsLoadLampModalOpen(false)
                  form.setFieldValue("material", newMaterial)
                  await router.invalidate()
                }}
                onClose={() => setIsLoadLampModalOpen(false)}
                actualLampsNamesList={materialsNamesList}
              />
            )}
          </div>
          <div className="order-3 flex items-end gap-3 md:order-none">
            <form.AppField name="inferenceFunction">
              {(field) => (
                <field.SelectFieldSimple
                  label="Fit function"
                  options={inferenceOptions.map((o) => ({ label: o.label, value: o.name }))}
                  className="min-w-0 flex-1"
                />
              )}
            </form.AppField>
            <form.AppField name="deegre">
              {(field) => (
                <field.StepperField
                  label="Degree"
                  min={1}
                  max={20}
                  step={1}
                  disabled={!needsDegree}
                  className="h-9 w-auto shrink-0 justify-center"
                />
              )}
            </form.AppField>
          </div>
          <div className="order-2 md:order-none">
            <form.AppField name="onlyOneLine">
              {(field) => <field.CheckboxField label="Show as a single line" />}
            </form.AppField>
          </div>
        </div>

        <hr className="my-6" />

        <CardTitle className="mb-1">Theoretical Comparison Lamp</CardTitle>
        <p className="mb-3 text-muted-foreground text-xs">
          Zoom on any spectrum: Ctrl + wheel (X), Ctrl + Shift + wheel (Y), drag to pan,
          double-click the axis to reset.
        </p>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <form.AppField name="minWavelength">
            {(field) => (
              <div className="flex items-end gap-1">
                <field.NumberField
                  label="Min. wavelength"
                  hight_modifier="h-7"
                  decimals={2}
                  className="w-36 text-sm tabular-nums"
                />
                <span className="text-gray-500">Å</span>
              </div>
            )}
          </form.AppField>
          <form.AppField name="maxWavelength">
            {(field) => (
              <div className="flex items-end gap-1">
                <field.NumberField
                  label="Max. wavelength"
                  hight_modifier="h-7"
                  decimals={2}
                  className="w-36 text-sm tabular-nums"
                />
                <span className="text-gray-500">Å</span>
              </div>
            )}
          </form.AppField>
          <Button size="sm" disabled className="h-7">
            <span className="icon-[ph--magic-wand-bold]" />
            Autodetect
          </Button>
        </div>

        <div className="mt-4 mb-1">
          <ReferenceLampRange
            material={material}
            materialArr={materialArr}
            onlyOneLine={onlyOneLine}
            minWavelength={minWavelength}
            setMinWavelength={(min) => form.setFieldValue("minWavelength", min)}
            maxWavelength={maxWavelength}
            setMaxWavelength={(max) => form.setFieldValue("maxWavelength", max)}
            hideX={true}
            height={30}
            backgroundColor="#D1D5DB"
          />
        </div>

        <ReferenceLampSpectrum
          minWavelength={minWavelength}
          maxWavelength={maxWavelength}
          material={material}
          materialArr={materialArr}
          onlyOneLine={onlyOneLine}
          materialPoints={materialPoints}
          setMaterialPoints={(points) => form.setFieldValue("materialPoints", points)}
          onDeleteIndex={onDeleteIndex}
        />
      </>
    )
  },
})
