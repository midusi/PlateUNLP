import { useStore } from "@tanstack/react-form"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { createFileRoute, useRouter } from "@tanstack/react-router"
import { useEffect, useMemo, useRef, useState } from "react"
import type { z } from "zod"
import { TextAreaFieldWithKnown } from "~/components/forms/textarea-field-with-known"
import { Button } from "~/components/ui/button"
import { Card, CardContent, CardFooter } from "~/components/ui/card"
import { useAppForm } from "~/hooks/use-app-form"
import { breadcrumb } from "~/lib/breadcrumbs"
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
import { getMaterialData, getMaterialDataQueryOptions } from "./-actions/get-material-data"
import { getMaterialsNames } from "./-actions/get-materials-names"
import { getOrAddCalibration } from "./-actions/get-or-add-calibration"
import { getSpectrums } from "./-actions/get-spectrums"
import { toggleObservationMirrored } from "./-actions/toggle-observation-mirrored"
import { updateCalibration } from "./-actions/update-calibration"
import { CalibrationSettingsUI } from "./-child-forms/CalibrationSettingsUI"
import { CalibrationDownloads } from "./-components/CalibrationDownloads"
import { CalibrationSaveStatus, type SaveStatus } from "./-components/CalibrationSaveStatus"
import { EmpiricalSpectra } from "./-components/EmpiricalSpectra"
import { InferenceAnalysisPanel } from "./-components/InferenceAnalysisPanel"
import { fitCalibration } from "./-utils/inference"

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
          title: "Calibrate",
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

  const [isMirroringX, setIsMirroringX] = useState(false)

  const scienceSpectrumId = spectrums.find((s) => s.type === "science")?.id
  const lampSpectrumIds = spectrums.filter((s) => s.type === "lamp").map((s) => s.id)

  /** Señales ya orientadas segun el espejado de la observacion */
  const { science, lampSignals } = useMemo(() => {
    const toSignal = (intensityArr: number[]) =>
      orientedIntensity(intensityArr, initialMetadata.mirrored).map((intensity, pixel) => ({
        pixel,
        intensity,
      }))
    return {
      science: toSignal(spectrums.find((s) => s.type === "science")?.intensityArr ?? []),
      lampSignals: spectrums
        .filter((s) => s.type !== "science")
        .map((s) => ({ spectrumId: s.id, data: toSignal(s.intensityArr) })),
    }
  }, [spectrums, initialMetadata.mirrored])

  const defaultValues: z.output<typeof TeoricalSpectrumConfigSchema> = {
    minWavelength: calibration.minWavelength,
    maxWavelength: calibration.maxWavelength,
    material: calibration.material,
    onlyOneLine: calibration.onlyOneLine,
    inferenceFunction: calibration.inferenceFunction,
    deegre: calibration.deegre,
    materialPoints: calibration.materialPoints,
    lampPoints: calibration.lampPoints,
    lampOffsets: lampSpectrumIds.map(
      (lampSpectrumId) =>
        calibration.lampOffsets.find((o) => o.lampSpectrumId === lampSpectrumId) ?? {
          lampSpectrumId,
          offset: 0,
        },
    ),
    CALNOTES: { value: calibration.CALNOTES, isKnown: calibration["CALNOTES?"] },
  }

  /** Ultimos valores que llegaron a la base, para informar el estado del autoguardado */
  const [savedValues, setSavedValues] = useState(() => JSON.stringify(defaultValues))
  const [saveFailed, setSaveFailed] = useState(false)

  const form = useAppForm({
    defaultValues,
    validators: { onChange: TeoricalSpectrumConfigSchema, onMount: TeoricalSpectrumConfigSchema },
    onSubmit: async ({ value }) => {
      try {
        setSaveFailed(false)
        await updateCalibration({
          data: {
            ...value,
            id: calibration.id,
            inferenceFunction: value.inferenceFunction as typeof calibration.inferenceFunction,
          },
        })
        setSavedValues(JSON.stringify(value))
      } catch (error) {
        setSaveFailed(true)
        notifyError("Failed to update calibration settings", error)
      }
    },
  })

  /**
   * Autoguardado a partir de los valores y no de los `listeners` del formulario: estos solo se
   * disparan desde un campo, y las marcas se editan con `form.setFieldValue`. El temporizador no
   * se cancela al desmontar, para no perder el ultimo cambio si se navega enseguida.
   */
  const values = useStore(form.store, (s) => s.values)
  const autosave = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    clearTimeout(autosave.current)
    if (JSON.stringify(values) === savedValues) return
    autosave.current = setTimeout(() => {
      if (form.state.isValid) form.handleSubmit()
    }, 500)
  }, [values, savedValues, form])

  const lampPoints = useStore(form.store, (s) => s.values.lampPoints)
  const materialPoints = useStore(form.store, (s) => s.values.materialPoints)
  const inferenceFunction = useStore(form.store, (s) => s.values.inferenceFunction)
  const deegre = useStore(form.store, (s) => s.values.deegre)
  const material = useStore(form.store, (s) => s.values.material)
  const lampOffsets = useStore(form.store, (s) => s.values.lampOffsets)

  const { data: currentMaterial } = useQuery({
    ...getMaterialDataQueryOptions(material),
    initialData: material === calibration.material ? materialData : undefined,
    placeholderData: keepPreviousData,
  })

  /** Funcion de cada lampara, y la de la ciencia (`combined`, el promedio de todas) */
  const lampCount = lampSpectrumIds.length
  const fit = useMemo(
    () =>
      fitCalibration({
        inferenceFunction,
        deegre,
        lampPoints: lampPoints.slice(0, lampCount),
        materialPoints,
      }),
    [inferenceFunction, deegre, lampPoints, materialPoints, lampCount],
  )
  function functionForLamp(index: number) {
    const own = fit.lamps[index]
    return typeof own === "function" ? own : fit.combined
  }

  const mirrorAxisLength = lampSignals[0]?.data.length || science.length
  const hasNegativeWavelengthDirection =
    !(fit.combined instanceof CustomError) &&
    mirrorAxisLength > 1 &&
    fit.combined(mirrorAxisLength - 1) - fit.combined(0) < 0

  /** Borra el par completo: la marca de cada lampara y la del material */
  function handleDeletePointAtIndex(index: number) {
    form.setFieldValue(
      "lampPoints",
      form.getFieldValue("lampPoints").map((points) => points.filter((_, i) => i !== index)),
    )
    form.setFieldValue(
      "materialPoints",
      form.getFieldValue("materialPoints").filter((_, i) => i !== index),
    )
  }

  async function handleMirrorEmpiricalX() {
    if (spectrums.length === 0) {
      notifyError("There is no empirical spectrum data to mirror")
      return
    }

    setIsMirroringX(true)
    try {
      const { lampPoints, lampOffsets } = await toggleObservationMirrored({
        data: { observationId: calibration.observationId },
      })
      form.setFieldValue("lampPoints", lampPoints)
      form.setFieldValue("lampOffsets", lampOffsets)
      await router.invalidate()
    } catch (error) {
      notifyError("Failed to mirror empirical spectra", error)
    } finally {
      setIsMirroringX(false)
    }
  }

  const exportMetadata = [
    ...plateMetadataFields(plateMetadata),
    ...observationMetadataFields(initialMetadata),
  ]

  const mirrorLabel = hasNegativeWavelengthDirection
    ? "Mirror lamp: inverted dispersion detected (wavelength decreases to the right)"
    : "Mirror lamp"
  const mirrorButton = (
    <Button
      variant="outline"
      size="icon"
      className={cn("size-7", initialMetadata.mirrored && "bg-accent! text-primary!")}
      onClick={handleMirrorEmpiricalX}
      disabled={isMirroringX || spectrums.length === 0}
      aria-label="Mirror lamp"
      aria-pressed={initialMetadata.mirrored}
      title={mirrorLabel}
    >
      <span
        className={cn(
          "size-4",
          isMirroringX ? "icon-[ph--spinner-bold] animate-spin" : "icon-[ph--flip-horizontal-bold]",
          hasNegativeWavelengthDirection && "text-amber-600",
        )}
      />
    </Button>
  )

  return (
    <>
      <div className="flex flex-col gap-4 lg:flex-row">
        <Card className="w-full sm:px-4 lg:min-w-0 lg:flex-1">
          <CardContent>
            <CalibrationSettingsUI
              form={form}
              materialArr={currentMaterial?.arr ?? []}
              materialsNamesList={listOfMaterials}
              onDeleteIndex={handleDeletePointAtIndex}
            />
          </CardContent>
          <CardContent>
            <EmpiricalSpectra
              lamps={lampSignals.map((lamp, index) => ({
                ...lamp,
                offset: lampOffsets[index]?.offset ?? 0,
              }))}
              science={science}
              lampPoints={lampPoints}
              setLampPoints={(points) => form.setFieldValue("lampPoints", points)}
              onDeleteIndex={handleDeletePointAtIndex}
              functionForLamp={functionForLamp}
              scienceFunction={fit.combined}
              action={mirrorButton}
            />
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
              selector={(state): SaveStatus => {
                if (!state.isValid) return "invalid"
                if (!state.isSubmitting && JSON.stringify(state.values) === savedValues)
                  return "saved"
                return saveFailed && !state.isSubmitting ? "failed" : "saving"
              }}
            >
              {(status) => <CalibrationSaveStatus status={status} />}
            </form.Subscribe>
          </CardFooter>
        </Card>

        <InferenceAnalysisPanel
          pixelToWavelengthFunction={functionForLamp(0)}
          lampPoints={lampPoints[0] ?? []}
          materialPoints={materialPoints}
          onDeleteIndex={handleDeletePointAtIndex}
        />
      </div>

      <form.Subscribe
        selector={(state) => ({
          isValid: state.isValid,
          isSubmitting: state.isSubmitting,
          values: state.values,
        })}
      >
        {({ isValid, isSubmitting, values }) => (
          <CalibrationDownloads
            lampSpectrumIds={lampSpectrumIds}
            scienceSpectrumId={scienceSpectrumId}
            disabled={!isValid || isSubmitting || fit.combined instanceof CustomError}
            fields={[
              ...exportMetadata,
              ...calibrationMetadataFields({
                material: values.material,
                inferenceFunction: values.inferenceFunction,
                CALNOTES: values.CALNOTES.value,
                "CALNOTES?": values.CALNOTES.isKnown,
              }),
            ]}
          />
        )}
      </form.Subscribe>
    </>
  )
}
