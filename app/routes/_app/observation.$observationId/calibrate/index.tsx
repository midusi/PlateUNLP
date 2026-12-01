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
import {
  calibrationMetadataFields,
  observationMetadataFields,
  plateMetadataFields,
} from "~/lib/fits-export-fields"
import { formatObservation } from "~/lib/format"
import { notifyError, notifySucces } from "~/lib/notifications"
import { CustomError } from "~/lib/utils"
import { getPlateMetadata } from "~/routes/_app/plate.$plateId/-actions/get-plate-metadata"
import { getPlateName } from "~/routes/_app/plate.$plateId/-actions/get-plate-name"
import { getProjectName } from "~/routes/_app/project.$projectId/-actions/get-project-name"
import { TeoricalSpectrumConfigSchema } from "~/types/calibrate"
import { getObservationMetadata } from "../-actions/get-observation-metadata"
import { updateSpectrumsIntensityArr } from "../-actions/update-spectrums-intensity-arr"
import { getMaterialData } from "./-actions/get-material-data"
import { getMaterialsNames } from "./-actions/get-materials-names"
import { getOrAddCalibration } from "./-actions/get-or-add-calibration"
import { getSpectrums } from "./-actions/get-spectrums"
import { updateCalibration } from "./-actions/update-calibration"
import { CalibrationSettingsUI, inferenceOptions } from "./-child-forms/CalibrationSettingsUI"
import { EmpiricalSpectrum } from "./-components/EmpiricalSpectrum"
import { InferenceAnalysisPanel } from "./-components/InferenceAnalysisPanel"
import {
  mirrorIntensityArr,
  mirrorLampOffsets,
  mirrorPointsX,
} from "./-utils/mirror-spectrum-orientation"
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

  const scienceSpectrum =
    spectrums
      .find((s) => s.type === "science")
      ?.intensityArr.map((n, idx) => ({
        pixel: idx,
        intensity: n,
      })) ?? []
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
      data: s.intensityArr.map((n, idx) => ({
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
          updateInferenceFuntionInStore(
            selectedFuntionOption,
            value.deegre,
            value.lampPoints,
            value.materialPoints,
            setPixelToWavelengthFunction,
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
    const lampPoints = (form.getFieldValue("lampPoints") as { x: number; y: number }[]) || []
    const materialPoints =
      (form.getFieldValue("materialPoints") as { x: number; y: number }[]) || []

    const newLampPoints = lampPoints.filter((_, i) => i !== index)
    const newMaterialPoints = materialPoints.filter((_, i) => i !== index)

    form.setFieldValue("lampPoints", newLampPoints)
    form.setFieldValue("materialPoints", newMaterialPoints)
  }

  async function handleMirrorEmpiricalX() {
    const spectrumsWithData = spectrums.filter((s) => s.intensityArr.length > 0)
    if (spectrumsWithData.length === 0) {
      notifyError("There is no empirical spectrum data to mirror")
      return
    }

    const axisLength = lamps[0]?.data.length || scienceSpectrum.length || spectrumsWithData[0].intensityArr.length
    if (axisLength <= 0) {
      notifyError("There is no empirical spectrum data to mirror")
      return
    }

    setIsMirroringX(true)
    try {
      const currentLampPoints =
        (form.getFieldValue("lampPoints") as { x: number; y: number }[]) ?? []
      const currentMaterialPoints =
        (form.getFieldValue("materialPoints") as { x: number; y: number }[]) ?? []
      const currentLampOffsets =
        (form.getFieldValue("lampOffsets") as { lampSpectrumId: string; offset: number }[]) ?? []

      const mirroredLampPoints = mirrorPointsX(currentLampPoints, axisLength)
      const mirroredLampOffsets = mirrorLampOffsets(currentLampOffsets)

      await Promise.all([
        updateSpectrumsIntensityArr({
          data: spectrumsWithData.map((s) => ({
            id: s.id,
            intensityArr: mirrorIntensityArr(s.intensityArr),
          })),
        }),
        updateCalibration({
          data: {
            id: calibration.id,
            lampPoints: mirroredLampPoints,
            materialPoints: currentMaterialPoints,
            lampOffsets: mirroredLampOffsets,
          },
        }),
      ])

      form.setFieldValue("lampPoints", mirroredLampPoints)
      form.setFieldValue("materialPoints", currentMaterialPoints)
      form.setFieldValue("lampOffsets", mirroredLampOffsets)

      const selectedFuntionOption = inferenceOptions.find(
        (f) => f.name === form.getFieldValue("inferenceFunction"),
      )
      if (selectedFuntionOption) {
        updateInferenceFuntionInStore(
          selectedFuntionOption,
          form.getFieldValue("deegre"),
          mirroredLampPoints,
          currentMaterialPoints,
          setPixelToWavelengthFunction,
        )
      }

      notifySucces("Empirical spectra mirrored")
      await router.invalidate()
    } catch (error) {
      notifyError("Failed to mirror empirical spectra", error)
    } finally {
      setIsMirroringX(false)
    }
  }

  return (
    <>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-3">
        <Card className="mx-auto w-full px-8 lg:col-span-2">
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
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs"
                  onClick={handleMirrorEmpiricalX}
                  disabled={isMirroringX || spectrums.length === 0}
                  title="Invert empirical spectra in X axis. Useful when the lamp spectrum is inverted (wavelength decreases to the right)."
                >
                  <span className="icon-[ph--arrows-left-right-bold] mr-1 size-3.5" />
                  {isMirroringX ? "Mirroring..." : "Mirror lamp"}
                </Button>
              </div>
            </div>
            {hasNegativeWavelengthDirection && (
              <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900 text-xs">
                Inverted dispersion detected (wavelength decreases to the right). Use <b>Mirror lamp</b>.
              </p>
            )}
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
                            {/* <fieldOffset.StepperField
                              className="shrink-0"
                              label="Offset"
                              min={-100}
                              max={100}
                              step={1}
                            /> */}
                          </CardTitle>
                          <EmpiricalSpectrum
                            data={lamp.data.map((point) => ({
                              pixel: point.pixel + (fieldOffset.state.value ?? 0),
                              intensity: point.intensity,
                            }))}
                            lampPoints={fieldLP.state.value}
                            setLampPoints={(arr: { x: number; y: number }[]) =>
                              fieldLP.handleChange(arr)
                            }
                            onDeleteIndex={handleDeletePointAtIndex}
                            pixelToWavelengthFunction={pixelToWavelengthFunction}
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
                      lampPoints={fieldLP.state.value}
                      setLampPoints={(arr: { x: number; y: number }[]) => fieldLP.handleChange(arr)}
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
                  pixelToWavelengthFunction={pixelToWavelengthFunction}
                  lampPoints={fieldLP.state.value}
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
