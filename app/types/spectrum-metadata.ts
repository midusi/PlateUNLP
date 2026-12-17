import { z } from "zod"
import { declination, fitsString, hourAngle, localDate, localDateTime, numericText } from "./utils"

/**
 * Describes a value that the user declared as "missing" or "lost".
 * Different from `null` or an empty string, which indicates that the user
 * didn't provide a value yet.
 */
const knowable = <T extends z.ZodType<string, string>>(field: T) =>
  z
    .object({
      value: z.string(),
      isKnown: z.boolean(),
    })
    // The value of an unknown field isn't used anywhere, so it isn't validated: a leftover
    // invalid text, hidden behind the disabled input, would block saving the whole form.
    .transform((data, ctx) => {
      if (!data.isKnown) return data
      const parsed = field.safeParse(data.value)
      if (parsed.success) return { ...data, value: parsed.data }
      for (const { message } of parsed.error.issues)
        ctx.addIssue({ code: "custom", message, path: ["value"] })
      return z.NEVER
    })

/** Whether a single field of a metadata form passes its own validation. */
function isValidField(schema: z.ZodObject, key: string, value: unknown): boolean {
  return (schema.shape[key] as z.ZodType | undefined)?.safeParse(value).success ?? true
}

/**
 * Part of the spectrum metadata is shared among all the spectra in a plate.
 * This schema defines the metadata for a single plate.
 */
export const PlateMetadataSchema = z.object({
  OBSERVAT: fitsString().min(1, "OBSERVAT must be selected."),
  "PLATE-N": fitsString().min(1, "PLATE-N cannot be empty."),
  TELESCOPE: knowable(fitsString()),
  INSTRUME: knowable(fitsString()),
  DETECTOR: knowable(fitsString()),
  OBSERVER: knowable(fitsString()),
  OBSNOTES: knowable(fitsString()),
  PLATNOTE: knowable(fitsString()),
  SCANNER: knowable(fitsString()),
  SCANRES: knowable(numericText()),
  SCANGAIN: knowable(numericText()),
  SCANSOFT: knowable(fitsString()),
  DATESCAN: knowable(localDate().or(z.literal(""))),
  SCANAUTH: knowable(fitsString()),
  SCANNOTE: knowable(fitsString()),
  SCANCOL: knowable(fitsString()),
  DATEPLT: knowable(localDate().or(z.literal(""))),
})
/**
 * Compute the completion percentage of the plate metadata.
 * It counts how many fields are filled in, considering `isKnown` and `value`.
 * Fields with an invalid value aren't counted, since they can't be saved.
 */
export function getPlateMetadataCompletion(metadata: z.infer<typeof PlateMetadataSchema>): {
  completed: number
  total: number
  percentage: number
} {
  const total = Object.keys(PlateMetadataSchema.shape).length
  const completed = Object.entries(metadata).filter(([key, value]) => {
    if (!isValidField(PlateMetadataSchema, key, value)) return false
    if (typeof value === "object") {
      return !value.isKnown || value.value.length > 0
    }
    return value.length > 0
  }).length
  return {
    completed,
    total,
    percentage: (completed / total) * 100,
  }
}

/**
 * This schema defines the metadata for a single observation with multiple spectra.
 */
export const ObservationMetadataSchema = z.object({
  OBJECT: fitsString(),
  "DATE-OBS": knowable(localDateTime().or(z.literal(""))), // yyyy-MM-ddTHH:mm[:ss[.sss]]
  EXPTIME: knowable(numericText()),
  IMAGETYP: knowable(fitsString()),

  "MAIN-ID": knowable(fitsString()),
  SPTYPE: knowable(fitsString()),
  RA: knowable(z.iso.time().or(z.literal(""))), // HH:mm:ss.sss (any precision)
  DEC: knowable(declination().or(z.literal(""))), // ±ddd:mm:ss.sss (any precision)
  EQUINOX: knowable(fitsString()),
  RA2000: knowable(z.iso.time().or(z.literal(""))), // HH:mm:ss.sss (any precision)
  DEC2000: knowable(declination().or(z.literal(""))), // ±ddd:mm:ss.sss (any precision)
  RA1950: knowable(z.iso.time().or(z.literal(""))), // HH:mm:ss.sss (any precision)
  DEC1950: knowable(declination().or(z.literal(""))), // ±ddd:mm:ss.sss (any precision)
  "DATE-ORG": knowable(localDateTime().or(z.literal(""))),
  JD: knowable(z.string().regex(z.regexes.number).or(z.literal(""))),
  ST: knowable(z.iso.time().or(z.literal(""))), // HH:mm:ss.sss (any precision)
  HA: knowable(hourAngle().or(z.literal(""))), // ±ddd:mm:ss.sss (any precision)
  AIRMASS: knowable(z.string().regex(z.regexes.number).or(z.literal(""))),
  OBJNOTES: knowable(fitsString()),
})
/**
 * Observation metadata fields derived from OBJECT + DATE-OBS (the "Compute the
 * rest of the metadata" step). They only make sense for an actual sky object,
 * so they are hidden in the form and omitted from the FITS export when
 * IMAGETYP is anything other than `object` (ignoring case and surrounding spaces).
 */
export const COMPUTED_OBSERVATION_FIELDS = [
  "MAIN-ID",
  "SPTYPE",
  "DATE-ORG",
  "JD",
  "ST",
  "HA",
  "RA",
  "DEC",
  "EQUINOX",
  "RA2000",
  "DEC2000",
  "RA1950",
  "DEC1950",
  "AIRMASS",
] as const satisfies readonly (keyof z.infer<typeof ObservationMetadataSchema>)[]

const COMPUTED_FIELD_SET = new Set<string>(COMPUTED_OBSERVATION_FIELDS)

/**
 * Whether the computed metadata applies — i.e. the observation is a known sky
 * object. Calibration frames (dark, zero, flat, arc) and unknown types omit it.
 */
export function exportsComputedMetadata(imageType: { value: string; isKnown: boolean }): boolean {
  return imageType.isKnown && imageType.value.trim().toLowerCase() === "object"
}

/**
 * Compute the completion percentage of the observation metadata.
 * It counts how many fields are filled in, considering `isKnown` and `value`.
 * Computed fields are excluded from the tally when they don't apply.
 */
export function getObservationMetadataCompletion(
  metadata: z.infer<typeof ObservationMetadataSchema>,
): { completed: number; total: number; percentage: number } {
  const showComputed = exportsComputedMetadata(metadata.IMAGETYP)
  const entries = Object.entries(metadata).filter(
    ([key]) => showComputed || !COMPUTED_FIELD_SET.has(key),
  )
  const total = entries.length
  const completed = entries.filter(([key, value]) => {
    if (!isValidField(ObservationMetadataSchema, key, value)) return false
    if (value && typeof value === "object") {
      return !value.isKnown || value.value.length > 0
    }
    return typeof value === "string" && value.length > 0
  }).length
  return {
    completed,
    total,
    percentage: total === 0 ? 100 : (completed / total) * 100,
  }
}

/** AIRMASS is physically 1 at zenith and rarely exceeds ~3 for usable spectra. */
const AIRMASS_MIN = 1
const AIRMASS_MAX = 3

/**
 * Southern-hemisphere use case: objects north of +10° are unusual for this
 * observatory. The full possible range (−90° to +90°) is enforced by the
 * `declination()` validator; this is only an atypical-value warning.
 */
const DEC_EXPECTED_MAX_DEG = 10

/** Known IMAGETYP values for this observatory. */
const IMAGETYP_KNOWN_VALUES = ["object", "dark", "zero", "flat", "arc"]

/**
 * Returns a map of field name → warning message for observation metadata values
 * that are valid but atypical. Only fields with `isKnown: true` and a non-empty
 * value are evaluated. Returns an empty object when everything looks normal.
 */
export function getObservationMetadataWarnings(
  metadata: z.infer<typeof ObservationMetadataSchema>,
): Partial<Record<keyof z.infer<typeof ObservationMetadataSchema>, string>> {
  const warnings: Partial<Record<keyof z.infer<typeof ObservationMetadataSchema>, string>> = {}

  // AIRMASS: expected approx. 1 to 3
  const airmass = metadata.AIRMASS
  if (airmass.isKnown && airmass.value !== "") {
    const val = Number(airmass.value)
    if (!Number.isNaN(val) && (val < AIRMASS_MIN || val > AIRMASS_MAX)) {
      warnings.AIRMASS = `Expected approx. ${AIRMASS_MIN} to ${AIRMASS_MAX}; review coordinates and observation date.`
    }
  }

  // DEC / DEC2000 / DEC1950: expected −90° to +10° (southern hemisphere)
  const decWarning = `Expected −90° to +${DEC_EXPECTED_MAX_DEG}° for southern-hemisphere targets.`
  for (const key of ["DEC", "DEC2000", "DEC1950"] as const) {
    const field = metadata[key]
    if (field.isKnown && field.value !== "") {
      const totalDeg = sexagesimalToDeg(field.value)
      if (totalDeg !== null && totalDeg > DEC_EXPECTED_MAX_DEG) {
        warnings[key] = decWarning
      }
    }
  }

  // EQUINOX: first four digits should match the year of DATE-OBS
  const equinox = metadata.EQUINOX
  const dateObs = metadata["DATE-OBS"]
  if (equinox.isKnown && equinox.value !== "" && dateObs.isKnown && dateObs.value !== "") {
    const obsYear = dateObs.value.slice(0, 4)
    const equinoxYear = equinox.value.trim().slice(0, 4)
    if (obsYear !== equinoxYear) {
      warnings.EQUINOX = `The first four digits should match the observation year (${obsYear}).`
    }
  }

  // IMAGETYP: expected one of the known values
  const imagetyp = metadata.IMAGETYP
  if (imagetyp.isKnown && imagetyp.value !== "") {
    const normalized = imagetyp.value.trim().toLowerCase()
    if (!IMAGETYP_KNOWN_VALUES.includes(normalized)) {
      warnings.IMAGETYP = `Expected one of: ${IMAGETYP_KNOWN_VALUES.join(", ")}.`
    }
  }

  return warnings
}

/**
 * Converts a signed sexagesimal string (±dd:mm:ss.sss) to decimal degrees.
 * Returns null if the string cannot be parsed.
 */
function sexagesimalToDeg(s: string): number | null {
  const sign = s.startsWith("-") ? -1 : 1
  const abs = s.replace(/^[+-]/, "")
  const parts = abs.split(":")
  if (parts.length < 2) return null
  const deg = Number(parts[0])
  const min = Number(parts[1])
  const sec = Number(parts[2] ?? 0)
  if ([deg, min, sec].some(Number.isNaN)) return null
  return sign * (deg + min / 60 + sec / 3600)
}

/** Limites del grado de ajuste de la traza de un espectro. */
export const FIT_DEGREE_MIN = 1
export const FIT_DEGREE_MAX = 8

/**
 * This schema defines the metadata for a extraction configuration of spectrums of a observation.
 */
export const ExtractionConfigurationSchema = z.object({
  // countMediasPoints: z.number().int().min(1, "Must be at least 1."),
  // apertureCoefficient: z.number().min(0.001, "Must be positive"),
  spectrums: z.array(
    z.object({
      id: z.string(),
      type: z.enum(["lamp", "science"]),
      imageWidth: z.number(),
      imageHeight: z.number(),
      imageLeft: z.number(),
      imageTop: z.number(),
      imageAngle: z.number().nullish(),
      countMediasPoints: z.number().min(2).max(20),
      apertureCoefficient: z.number().min(0.5).max(1.5), 
      fitDegree: z.number().int().min(FIT_DEGREE_MIN).max(FIT_DEGREE_MAX)
    })
  ),
})
