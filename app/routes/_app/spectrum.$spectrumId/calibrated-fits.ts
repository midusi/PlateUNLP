import { createFileRoute } from "@tanstack/react-router"
import { db } from "~/db"
import { calibrateByLamps } from "~/lib/calibrate-by-lamps"
import { calibratedSpectrumToFITS, observationToFITSFilename, unknownable } from "~/lib/fits"
import { obsLabel } from "~/lib/obs-n"
import { orientedIntensity } from "~/lib/oriented-intensity"
import { legendreAlgoritm, linearRegression, piecewiseLinearRegression } from "~/lib/utils"

export const Route = createFileRoute("/_app/spectrum/$spectrumId/calibrated-fits")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const spectrum = await db.query.spectrum.findFirst({
          where: (t, { eq }) => eq(t.id, params.spectrumId),
          with: {
            observation: {
              with: {
                plate: {
                  with: { observatory: true, project: true },
                },
                spectra: {
                  columns: {
                    id: true,
                    type: true,
                  },
                },
                calibration: true,
              },
            },
          },
        })
        if (!spectrum) return new Response("Not found", { status: 404 })

        const { observation } = spectrum
        const calibration = observation.calibration
        const orientedArr = orientedIntensity(spectrum.intensityArr, observation.mirrored)
        if (!calibration) {
          return new Response("Calibration not found", { status: 404 })
        }

        const lampSpectrumIds = observation.spectra
          .filter((observationSpectrum) => observationSpectrum.type === "lamp")
          .map((observationSpectrum) => observationSpectrum.id)
        const lampPointsBySpectrum = calibration.lampPoints
        // Una lampara se calibra con sus puntos; la ciencia, con las funciones de todas las lamparas
        const lampOffset =
          spectrum.type === "lamp"
            ? (calibration.lampOffsets.find((offset) => offset.lampSpectrumId === spectrum.id)
                ?.offset ?? 0)
            : 0
        const pointsToFit =
          spectrum.type === "lamp"
            ? [
                (
                  lampPointsBySpectrum[lampSpectrumIds.indexOf(spectrum.id)] ??
                  lampPointsBySpectrum[0] ??
                  []
                ).map((point) => ({ x: point.x + lampOffset, y: point.y })),
              ]
            : lampPointsBySpectrum.slice(0, lampSpectrumIds.length)

        if (
          calibration.materialPoints.length === 0 ||
          pointsToFit.every((points) => points.length === 0)
        ) {
          return new Response("Calibration points not found", { status: 400 })
        }

        let calibrate: (value: number) => number
        try {
          const { combined } = calibrateByLamps(pointsToFit, calibration.materialPoints, (x, y) =>
            calibration.inferenceFunction === "Linear regresion"
              ? linearRegression(x, y)
              : calibration.inferenceFunction === "Piece wise linear regression"
                ? piecewiseLinearRegression(x, y)
                : legendreAlgoritm(x, y, calibration.deegre),
          )
          if (combined instanceof Error) throw combined
          calibrate = combined
        } catch (error) {
          return new Response(error instanceof Error ? error.message : "Invalid calibration", {
            status: 400,
          })
        }

        const lastPixel = Math.max(0, orientedArr.length - 1)
        const wavelengthStart = calibrate(0)
        const wavelengthEnd = calibrate(lastPixel)
        const wavelengthStep =
          orientedArr.length > 1 ? (wavelengthEnd - wavelengthStart) / (orientedArr.length - 1) : 0

        const plate = observation.plate
        const obsNameLabel = observation.OBJECT + "." + obsLabel(observation.name)
        const fileName = observationToFITSFilename(
          plate["PLATE-N"],
          obsNameLabel,
          `${spectrum.type}.calibrated`,
        )

        const fits = calibratedSpectrumToFITS(orientedArr, {
          fileName,
          origin: plate.project.name,
          plateNumber: plate["PLATE-N"],
          observatory: plate.OBSERVAT,
          observatoryTimezone: plate.observatory.timezone,
          telescope: unknownable(plate.TELESCOPE, plate["TELESCOPE?"]),
          instrument: unknownable(plate.INSTRUME, plate["INSTRUME?"]),
          detector: unknownable(plate.DETECTOR, plate["DETECTOR?"]),
          observer: unknownable(plate.OBSERVER, plate["OBSERVER?"]),
          observerNotes: unknownable(plate.OBSNOTES, plate["OBSNOTES?"]),
          plateNotes: unknownable(plate.PLATNOTE, plate["PLATNOTE?"]),
          scanner: unknownable(plate.SCANNER, plate["SCANNER?"]),
          scanResolution: unknownable(plate.SCANRES, plate["SCANRES?"]),
          scanGain: unknownable(plate.SCANGAIN, plate["SCANGAIN?"]),
          scanSoftware: unknownable(plate.SCANSOFT, plate["SCANSOFT?"]),
          dateScan: unknownable(plate.DATESCAN, plate["DATESCAN?"]),
          scanAuthor: unknownable(plate.SCANAUTH, plate["SCANAUTH?"]),
          scannerNotes: unknownable(plate.SCANNOTE, plate["SCANNOTE?"]),
          scanCol: unknownable(plate.SCANCOL, plate["SCANCOL?"]),
          datePlt: unknownable(plate.DATEPLT, plate["DATEPLT?"]),
          obsN: obsLabel(observation.name) || undefined,
          objectNotes: unknownable(observation.OBJNOTES, observation["OBJNOTES?"]),
          object: unknownable(observation.OBJECT, observation["OBJECT?"]),
          dateObs: unknownable(observation["DATE-OBS"], observation["DATE-OBS?"]),
          dateOrg: unknownable(observation["DATE-ORG"], observation["DATE-ORG?"]),
          exptime: unknownable(observation.EXPTIME, observation["EXPTIME?"]),
          imageType: unknownable(observation.IMAGETYP, observation["IMAGETYP?"]),
          mainId: unknownable(observation["MAIN-ID"], observation["MAIN-ID?"]),
          spectralType: unknownable(observation.SPTYPE, observation["SPTYPE?"]),
          ra: unknownable(observation.RA, observation["RA?"]),
          dec: unknownable(observation.DEC, observation["DEC?"]),
          epoch: unknownable(observation.EQUINOX, observation["EQUINOX?"]),
          equinox: unknownable(observation.EQUINOX, observation["EQUINOX?"]),
          ra2000: unknownable(observation.RA2000, observation["RA2000?"]),
          dec2000: unknownable(observation.DEC2000, observation["DEC2000?"]),
          ra1950: unknownable(observation.RA1950, observation["RA1950?"]),
          dec1950: unknownable(observation.DEC1950, observation["DEC1950?"]),
          jd: unknownable(observation.JD, observation["JD?"]),
          siderealTime: unknownable(observation.ST, observation["ST?"]),
          hourAngle: unknownable(observation.HA, observation["HA?"]),
          airmass: unknownable(observation.AIRMASS, observation["AIRMASS?"]),
          calibrationMaterial: calibration.material,
          calibrationFunction: calibration.inferenceFunction,
          calibrationNotes: unknownable(calibration.CALNOTES, calibration["CALNOTES?"]),
          wavelengthStart,
          wavelengthStep,
          wavelengthUnit: "Angstrom",
        })

        if (calibration.inferenceFunction !== "Linear regresion") {
          fits.header.appendHistory(
            "Non-linear calibration was linearized for CRVAL1/CDELT1 export",
          )
        }

        return new Response(fits.toBuffer(), {
          headers: {
            "Content-Type": "application/fits",
            "Content-Disposition": `attachment; filename="${fileName}"`,
            "Cache-Control": "no-store",
          },
        })
      },
    },
  },
})
