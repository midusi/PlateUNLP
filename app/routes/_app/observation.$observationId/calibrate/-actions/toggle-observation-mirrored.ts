import { createServerFn } from "@tanstack/react-start"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "~/db"
import * as s from "~/db/schema"
import { mirrorLampOffsets, mirrorPointsX } from "../-utils/mirror-spectrum-orientation"

export const toggleObservationMirrored = createServerFn({ method: "POST" })
  .validator(
    z.object({
      observationId: z.string(),
    }),
  )
  .handler(async ({ data }) => {
    const observation = await db.query.observation.findFirst({
      where: (observation, { eq }) => eq(observation.id, data.observationId),
      columns: {
        id: true,
        mirrored: true,
      },
      with: {
        calibration: {
          columns: {
            id: true,
            lampPoints: true,
            materialPoints: true,
            lampOffsets: true,
          },
        },
        spectra: {
          columns: {
            intensityArr: true,
          },
        },
      },
    })

    if (!observation) throw new Error(`Observation with id ${data.observationId} not found`)
    if (!observation.calibration) throw new Error(`Calibration for observation ${data.observationId} not found`)

    const spectrumLength =
      observation.spectra.find((spectrum) => spectrum.intensityArr.length > 0)?.intensityArr.length ??
      (observation.calibration.lampPoints.flat().length > 0
        ? Math.max(...observation.calibration.lampPoints.flat().map((point) => point.x)) + 1
        : 0)

    const mirroredLampPoints =
      spectrumLength > 0
        ? observation.calibration.lampPoints.map((pointsByLamp) =>
            mirrorPointsX(pointsByLamp, spectrumLength),
          )
        : observation.calibration.lampPoints

    const mirroredLampOffsets = mirrorLampOffsets(observation.calibration.lampOffsets)

    await db.transaction(async (tx) => {
      await tx
        .update(s.observation)
        .set({ mirrored: !observation.mirrored })
        .where(eq(s.observation.id, observation.id))

      await tx
        .update(s.calibration)
        .set({
          lampPoints: mirroredLampPoints,
          materialPoints: observation.calibration.materialPoints,
          lampOffsets: mirroredLampOffsets,
        })
        .where(eq(s.calibration.id, observation.calibration.id))
    })

    return {
      mirrored: !observation.mirrored,
      lampPoints: mirroredLampPoints,
      lampOffsets: mirroredLampOffsets,
    }
  })
