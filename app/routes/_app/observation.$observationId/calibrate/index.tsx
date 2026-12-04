import { createFileRoute, useRouter } from "@tanstack/react-router"
import { useRef, useState } from "react"
import type { z } from "zod"
import { FITSExportButton } from "~/components/FITSExportButton"
import { TextAreaFieldWithKnown } from "~/components/forms/textarea-field-with-known"
import { Button } from "~/components/ui/button"
import { Card, CardContent, CardFooter, CardTitle } from "~/components/ui/card"
import { useAppForm } from "~/hooks/use-app-form"
import { useGlobalStore } from "~/hooks/use-global-store"
import { breadcrumb } from "~/lib/breadcrumbs"
import type { PixelToWavelength } from "~/lib/calibrate-by-lamps"
import {
  calibrationMetadataFields,
  observationMetadataFields,
  plateMetadataFields,
} from "~/lib/fits-export-fields"
import { formatObservation } from "~/lib/format"
import { notifyError } from "~/lib/notifications"
import { orientedIntensity } from "~/lib/oriented-intensity"
import { CustomError, cn } from "~/lib/utils"
import { getPlateMetadata } from "~/routes/_app/plate.$plateId/-actions/get-plate-metadata"
import { getPlateName } from "~/routes/_app/plate.$plateId/-actions/get-plate-name"
import { getProjectName } from "~/routes/_app/project.$projectId/-actions/get-project-name"
import { TeoricalSpectrumConfigSchema } from "~/types/calibrate"
import { getObservationMetadata } from "../-actions/get-observation-metadata"
import { getMaterialData } from "./-actions/get-material-data"
import { getMaterialsNames } from "./-actions/get-materials-names"
import { getOrAddCalibration } from "./-actions/get-or-add-calibration"
import { getSpectrums } from "./-actions/get-spectrums"
import { toggleObservationMirrored } from "./-actions/toggle-observation-mirrored"
import { updateCalibration } from "./-actions/update-calibration"
import { CalibrationSettingsUI, inferenceOptions } from "./-child-forms/CalibrationSettingsUI"
import { EmpiricalSpectrum } from "./-components/EmpiricalSpectrum"
import { InferenceAnalysisPanel } from "./-components/InferenceAnalysisPanel"
import { updateInferenceFuntionInStore } from "./-utils/updateInferenceFunctionInStore"

export const Route = createFileRoute("/_app/observation/$observationId/calibrate/")({
  component: RouteComponent,
  loader: async ({ params }) => {
    const [project, plate, initialMetadata, spectrums, calibration, listOfMaterials] =
      await Promise.all([
        getProjectName({
          data: { from: "observation", id: params.observationId },
        }),
        getPlateName({
          data: { from: "observation", id: params.observationId },
        }),
        getObservationMetadata({
          data: { observationId: params.observationId },
        }),
        getSpectrums({ data: { observationId: params.observationId } }),
        getOrAddCalibration({ data: { observationId: params.observationId } }),
        getMaterialsNames(),
      ])

    const [materialData, plateMetadata] = await Promise.all([
      getMaterialData({ data: { materialName: calibration.material } }),
      getPlateMetadata({ data: { plateId: plate.id } }),
    ])

    return {
      breadcrumbs: [
        breadcrumb({
          title: project.name,
          to: "/project/$projectId",
          params: { projectId: project.id },
        }),
        breadcrumb({
          title: `Plate ${plate["PLATE-N"]}`,
          to: "/plate/$plateId",
          params: { plateId: plate.id },
        }),
        breadcrumb({
          title: formatObservation(initialMetadata),
          to: "/observation/$observationId",
          params: { observationId: params.observationId },
        }),
        breadcrumb({
          title: `Calibrate`,
          to: "/observation/$observationId/calibrate",
          params: { observationId: params.observationId },
        }),
      ],
      spectrums: spectrums,
      calibration: calibration,
      materialData: materialData,
      listOfMaterials: listOfMaterials,
      plateMetadata,
      initialMetadata,
    }
  },
})

function RouteComponent() {
  const router = useRouter()
  const { spectrums, calibration, materialData, listOfMaterials, plateMetadata, initialMetadata } =
    Route.useLoaderData()

  const plateFields = plateMetadataFields(plateMetadata)
  const observationFields = observationMetadataFields(initialMetadata)

  const lastMaterial = useRef<string>(calibration.material)
  const [materialArr, setMaterialArr] = useState<
    { wavelength: number; material: string; intensity: number }[]
  >(materialData?.arr ?? [])
  const [isMirroringX, setIsMirroringX] = useState(false)

  const [pixelToWavelengthFunction, setPixelToWavelengthFunction] = useGlobalStore((s) => [
    s.pixelToWavelengthFunction,
    s.setPixelToWavelengthFunction,
  ])

  /** Funcion propia de cada lampara; la del store es la de la ciencia (promedio de todas) */
  const [lampFunctions, setLampFunctions] = useState<(PixelToWavelength | CustomError)[]>([])
  function functionForLamp(idx: number) {
    const own = lampFunctions[idx]
    return typeof own === "function" ? own : pixelToWavelengthFunction
  }

  const scienceSpectrum =
    orientedIntensity(
      spectrums.find((s) => s.type === "science")?.intensityArr ?? [],
      initialMetadata.mirrored,
    ).map((n, idx) => ({
        pixel: idx,
        intensity: n,
      }))
  const scienceSpectrumId = spectrums.find((s) => s.type === "science")?.id
  const lampSpectrumIds = spectrums.filter((s) => s.type === "lamp").map((s) => s.id)

  const normalizedLampOffsets = lampSpectrumIds.map((lampSpectrumId) => {
    const persistedOffset = calibration.lampOffsets.find((o) => o.lampSpectrumId === lampSpectrumId)
    return persistedOffset ?? { lampSpectrumId, offset: 0 }
  })

  const lamps = spectrums
    .filter((s) => s.type !== "science")
    .map((s, idx) => ({
      spectrumId: s.id,
      id: idx,
      data: orientedIntensity(s.intensityArr, initialMetadata.mirrored).map((n, idx) => ({
        pixel: idx,
        intensity: n,
      })),
    }))

  const mirrorAxisLength = lamps[0]?.data.length || scienceSpectrum.length || 0
  const hasNegativeWavelengthDirection =
    !(pixelToWavelengthFunction instanceof CustomError) &&
    mirrorAxisLength > 1 &&
    pixelToWavelengthFunction(mirrorAxisLength - 1) - pixelToWavelengthFunction(0) < 0

  const defaultValues: z.output<typeof TeoricalSpectrumConfigSchema> = {
    minWavelength: calibration.minWavelength,
    maxWavelength: calibration.maxWavelength,
    material: calibration.material,
    onlyOneLine: calibration.onlyOneLine,
    inferenceFunction: calibration.inferenceFunction,
    deegre: calibration.deegre,
    materialPoints: calibration.materialPoints,
    lampPoints: calibration.lampPoints,
    lampOffsets: normalizedLampOffsets,
    CALNOTES: { value: calibration.CALNOTES, isKnown: calibration["CALNOTES?"] },
  }

  const form = useAppForm({
    defaultValues,
    validators: { onChange: TeoricalSpectrumConfigSchema, onMount: TeoricalSpectrumConfigSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        if (formApi.state.isValid) {
          await updateCalibration({
            data: {
              id: calibration.id,
              minWavelength: value.minWavelength,
              maxWavelength: value.maxWavelength,
              material: value.material,
              inferenceFunction: value.inferenceFunction as
                | "Linear regresion"
                | "Piece wise linear regression"
                | "Legendre",
              onlyOneLine: value.onlyOneLine,
              deegre: value.deegre,
              materialPoints: value.materialPoints,
              lampPoints: value.lampPoints,
              lampOffsets: value.lampOffsets,
              CALNOTES: value.CALNOTES,
            },
          })

          /** Si el material cambio entonces hay que pedir los datos del nuevo material */
          if (lastMaterial.current !== value.material) {
            const materialData = await getMaterialData({
              data: { materialName: value.material },
            })
            setMaterialArr(materialData?.arr ?? [])
            lastMaterial.current = value.material
          }

          const selectedFuntionOption = inferenceOptions.find(
            (f) => f.name === value.inferenceFunction,
          )!
          setLampFunctions(
            updateInferenceFuntionInStore(
              selectedFuntionOption,
              value.deegre,
              value.lampPoints.slice(0, lampSpectrumIds.length),
              value.materialPoints,
              setPixelToWavelengthFunction,
            ),
          )
        }

        /**
         * Activar esto proboca que los formularios se reseteen continuamient
         * con valores incorrectos por mas de que la db este ok
         */
        //formApi.reset(value)
      } catch (error) {
        notifyError("Failed to update calibration settings", error)
      }
    },
    listeners: {
      onChange: async ({ formApi }) => {
        // autosave logic
        if (formApi.state.isValid) {
          formApi.handleSubmit()
        }
      },
      onMount: async ({ formApi }) => {
        // autosave logic
        if (formApi.state.isValid) {
          formApi.handleSubmit()
        }
      },
      onChangeDebounceMs: 500,
    },
  })

  function handleDeletePointAtIndex(index: number) {
    const lampPoints =
      (form.getFieldValue("lampPoints") as { x: number; y: number }[][]) || []
    const materialPoints =
      (form.getFieldValue("materialPoints") as { x: number; y: number }[]) || []

    const newLampPoints = lampPoints.map((lampPointsBySpectrum) =>
      lampPointsBySpectrum.filter((_, i) => i !== index),
    )
    const newMaterialPoints = materialPoints.filter((_, i) => i !== index)

    form.setFieldValue("lampPoints", newLampPoints)
    form.setFieldValue("materialPoints", newMaterialPoints)
  }

  async function handleMirrorEmpiricalX() {
    if (spectrums.length === 0) {
      notifyError("There is no empirical spectrum data to mirror")
      return
    }

    setIsMirroringX(true)
    try {
      const { mirrored, lampPoints, lampOffsets } = await toggleObservationMirrored({
        data: { observationId: calibration.observationId },
      })

      const currentMaterialPoints =
        (form.getFieldValue("materialPoints") as { x: number; y: number }[]) ?? []

      form.setFieldValue("lampPoints", lampPoints)
      form.setFieldValue("lampOffsets", lampOffsets)

      const selectedFuntionOption = inferenceOptions.find(
        (f) => f.name === form.getFieldValue("inferenceFunction"),
      )
      if (selectedFuntionOption) {
        setLampFunctions(
          updateInferenceFuntionInStore(
            selectedFuntionOption,
            form.getFieldValue("deegre"),
            lampPoints.slice(0, lampSpectrumIds.length),
            currentMaterialPoints,
            setPixelToWavelengthFunction,
          ),
        )
      }
      await router.invalidate()
    } catch (error) {
      notifyError("Failed to mirror empirical spectra", error)
    } finally {
      setIsMirroringX(false)
    }
  }

  return (
    <>
      <div className="flex flex-col gap-4 lg:flex-row">
        <Card className="w-full px-8 lg:min-w-0 lg:flex-1">
          <CardContent>
            
            <CalibrationSettingsUI
              form={form}
              materialArr={materialArr}
              materialsNamesList={listOfMaterials}
              onDeleteIndex={handleDeletePointAtIndex}
            />
          </CardContent>
          <CardContent>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="mb-0">Teorical Comparison Lamp</CardTitle>
              <div className="flex items-center rounded-md border bg-background p-1 shadow-xs">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className={cn("size-8", initialMetadata.mirrored && "bg-accent! text-primary!")}
                  onClick={handleMirrorEmpiricalX}
                  disabled={isMirroringX || spectrums.length === 0}
                  aria-label="Mirror lamp"
                  aria-pressed={initialMetadata.mirrored}
                  title={
                    hasNegativeWavelengthDirection
                      ? "Mirror lamp: inverted dispersion detected (wavelength decreases to the right)"
                      : "Mirror lamp"
                  }
                >
                  <span
                    className={cn(
                      "size-4",
                      isMirroringX
                        ? "icon-[ph--spinner-bold] animate-spin"
                        : "icon-[ph--flip-horizontal-bold]",
                      hasNegativeWavelengthDirection && "text-amber-600",
                    )}
                  />
                </Button>
              </div>
            </div>
            {/* Grafico de interacción para calibrar respecto a lampara teorica */}
            <form.Field name="lampPoints">
              {(fieldLP) => (
                <div className="flex flex-col gap-0">
                  {/* Grafico espectro calibrado para cada lampara */}
                  {lamps.map((lamp, idx) => (
                    <form.AppField
                      key={`TeoricalSpectrumLamp-${lamp.id}`}
                      name={`lampOffsets[${idx}].offset`}
                    >
                      {(fieldOffset) => (
                        <div>
                          <CardTitle className="mb-1">
                            Empirical Comparison Lamp {idx}
                          </CardTitle>
                          <EmpiricalSpectrum
                            data={lamp.data.map((point) => ({
                              pixel: point.pixel + (fieldOffset.state.value ?? 0),
                              intensity: point.intensity,
                            }))}
                            lampPoints={fieldLP.state.value[idx] ?? []}
                            setLampPoints={(arr: { x: number; y: number }[]) => {
                              // Sin huecos: marcar primero la lampara 2 dejaba un elemento
                              // indefinido y el formulario no se guardaba
                              const current = fieldLP.state.value ?? []
                              const newLampPoints = Array.from(
                                { length: Math.max(current.length, idx + 1) },
                                (_, i) => current[i] ?? [],
                              )
                              newLampPoints[idx] = arr
                              fieldLP.handleChange(newLampPoints)
                            }}
                            onDeleteIndex={handleDeletePointAtIndex}
                            pixelToWavelengthFunction={functionForLamp(idx)}
                          />
                        </div>
                      )}
                    </form.AppField>
                  ))}

                  <hr className="my-8" />

                  {/* Grafico espectro calibrado ciencia */}
                  <div>
                    <CardTitle className="mb-1">Empirical Science Spectrum</CardTitle>
                    <EmpiricalSpectrum
                      data={scienceSpectrum}
                      lampPoints={fieldLP.state.value[0] ?? []}
                      setLampPoints={(arr: { x: number; y: number }[]) => {
                        const newLampPoints = [...(fieldLP.state.value ?? [])]
                        newLampPoints[0] = arr
                        fieldLP.handleChange(newLampPoints)
                      }}
                      onDeleteIndex={handleDeletePointAtIndex}
                      pixelToWavelengthFunction={pixelToWavelengthFunction}
                      showLines={false}
                    />
                  </div>
                </div>
              )}
            </form.Field>
          </CardContent>
          <CardContent>
            <TextAreaFieldWithKnown
              form={form}
              fields="CALNOTES"
              label="CALNOTES"
              placeholder="e.g. lamp lines blended near 4500Å; used Legendre fit of degree 3"
              description="Calibration notes."
              rows={3}
            />
          </CardContent>
          <CardFooter className="flex justify-end">
            <form.Subscribe
              selector={(formState) => [
                formState.isValid,
                formState.isSubmitting,
                formState.isDirty,
              ]}
            >
              {([isValid, isSubmitting, isDirty]) => (
                <p className="flex items-center text-muted-foreground text-xs italic">
                  {!isValid ? (
                    <>
                      <span>Changes aren't beign saved! Please fix the errors above</span>
                      <span className="icon-[ph--warning-circle-bold] ml-1 size-3" />
                    </>
                  ) : isSubmitting || isDirty ? (
                    <>
                      <span>Saving changes...</span>
                      <span className="icon-[ph--spinner-bold] ml-1 size-3 animate-spin" />
                    </>
                  ) : (
                    <>
                      <span>Settings saved on database</span>
                      <span className="icon-[ph--cloud-arrow-up-bold] ml-1 size-3" />
                    </>
                  )}
                </p>
              )}
            </form.Subscribe>
          </CardFooter>
        </Card>

        <form.Field name="lampPoints">
          {(fieldLP) => (
            <form.Field name="materialPoints">
              {(fieldMP) => (
                <InferenceAnalysisPanel
                  pixelToWavelengthFunction={functionForLamp(0)}
                  lampPoints={fieldLP.state.value[0] ?? []}
                  materialPoints={fieldMP.state.value}
                  onDeleteIndex={handleDeletePointAtIndex}
                />
              )}
            </form.Field>
          )}
        </form.Field>
      </div>

      <form.Subscribe
        selector={(formState) => ({
          isValid: formState.isValid,
          isSubmitting: formState.isSubmitting,
          values: formState.values,
        })}
      >
        {({ isValid, isSubmitting, values }) => {
          const exportFields = [
            ...plateFields,
            ...observationFields,
            ...calibrationMetadataFields({
              material: values.material,
              inferenceFunction: values.inferenceFunction,
              CALNOTES: values.CALNOTES.value,
              "CALNOTES?": values.CALNOTES.isKnown,
            }),
          ]
          return (
            <div className="my-4 flex w-full flex-wrap justify-center gap-4">
              {lampSpectrumIds.map((lampId, idx) => (
                <FITSExportButton
                  key={lampId}
                  href={`/spectrum/${lampId}/calibrated-fits`}
                  disabled={
                    !isValid || isSubmitting || pixelToWavelengthFunction instanceof CustomError
                  }
                  variant="outline"
                  fields={exportFields}
                >
                  <span className="icon-[ph--lightbulb]" />
                  {`Download lamp (${idx + 1})`}
                </FITSExportButton>
              ))}
              {scienceSpectrumId && (
                <FITSExportButton
                  href={`/spectrum/${scienceSpectrumId}/calibrated-fits`}
                  disabled={
                    !isValid || isSubmitting || pixelToWavelengthFunction instanceof CustomError
                  }
                  fields={exportFields}
                >
                  <span className="icon-[ph--planet]" />
                  Download science
                </FITSExportButton>
              )}
            </div>
          )
        }}
      </form.Subscribe>
    </>
  )
}
