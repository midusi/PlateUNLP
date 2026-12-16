import { TZDate } from "@date-fns/tz"
import { z } from "zod"
import { findUnconvertibleCharacter } from "../lib/ascii"

/**
 * Text metadata. FITS headers only admit printable ASCII (standard version 4.0,
 * section "4.2.1.1 Single-record string keywords"), but the value is stored as
 * the user types it: accents, typographic quotes and the like are converted when
 * exported (see `~/lib/ascii`). Only characters that would be lost are rejected.
 */
export const fitsString = () =>
  z
    .string()
    .trim()
    .superRefine((value, ctx) => {
      const c = findUnconvertibleCharacter(value)
      if (c !== undefined) ctx.addIssue({ code: "custom", message: `Invalid character: '${c}'` })
    })

/**
 * Validates a local ISO 8601 datetime string without timezone information.
 * Accepts `YYYY-MM-DDTHH:mm`, optionally with seconds and fractional seconds.
 */
export const localDateTime = () =>
  z
    .string()
    .regex(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/g,
      "Invalid datetime format, expected YYYY-MM-DDTHH:mm[:ss[.sss]]",
    )

export const localDate = () =>
  z
    .string()
    .regex(
      /^\d{4}-\d{2}-\d{2}$/g,
      "Invalid date format, expected YYYY-MM-DD",
    )

/**
 * Validates a numeric string that should be preserved as plain text in forms.
 */
export const numericText = () =>
  z.string().regex(/^(?:|[+-]?(?:\.\d+|\d+(?:\.\d*)?))$/g, "Invalid numeric value")

/**
 * Validates a sexagesimal string in the format as
 * ±ddd:mm:ss.sss, of any precision as long as it's less than 360 deg.
 */
export const sexasegimal = () =>
  z
    .string()
    .regex(
      /[+-]?(?:[0-2]\d|3[0-5]|\d)?\d:[0-5]\d:[0-5]\d(?:\.\d+)?/g,
      "Invalid sexagesimal format, expected ±ddd:mm:ss.sss",
    )

/**
 * Validates a declination value in sexagesimal format (±dd:mm:ss.sss).
 * The absolute value must be between 0° and 90° inclusive, so values like
 * `+91:00:00` or `-90:00:01` are rejected.
 */
export const declination = () =>
  sexasegimal().refine(
    (s) => {
      const abs = s.replace(/^[+-]/, "")
      const [degStr, minStr, secStr] = abs.split(":")
      const deg = Number(degStr)
      const min = Number(minStr)
      const sec = Number(secStr ?? 0)
      const totalDeg = deg + min / 60 + sec / 3600
      return totalDeg <= 90
    },
    "Declination must be between −90° and +90°",
  )

/**
 * Validates a Hour Angle value in sexagesimal format (HH:mm:ss.sss).
 * The value must be between 0 h and 24 h exclusive (i.e. < 24:00:00), with no
 * sign prefix.  Values like `24:00:00` or `−01:00:00` are rejected.
 */
export const hourAngle = () =>
  z
    .string()
    .regex(
      /^\d{1,2}:[0-5]\d:[0-5]\d(?:\.\d+)?$/g,
      "Invalid hour angle format, expected HH:mm:ss[.sss] (no sign)",
    )
    .refine(
      (s) => {
        const [hStr, mStr, sStr] = s.split(":")
        const h = Number(hStr)
        const m = Number(mStr)
        const sec = Number(sStr ?? 0)
        const totalH = h + m / 60 + sec / 3600
        return totalH >= 0 && totalH < 24
      },
      "Hour angle must be between 0 h and 24 h (exclusive)",
    )

/**
 * Validates an IANA time zone name (e.g. `America/Argentina/Buenos_Aires`).
 * Uses `TZDate`, the same constructor that `getLocalDateTime` and
 * `toLocalObservationDateTime` rely on, so any value accepted here can be used
 * to compute the local datetime of an observation.
 */
export const ianaTimezone = () =>
  z
    .string()
    .min(1)
    .regex(/^[A-Za-z]/, "Invalid IANA time zone, it must start with a letter")
    .refine((tz) => {
      try {
        return !Number.isNaN(new TZDate(0, tz).getTime())
      } catch {
        return false
      }
    }, "Invalid IANA time zone, expected a name like America/Argentina/Buenos_Aires")
    