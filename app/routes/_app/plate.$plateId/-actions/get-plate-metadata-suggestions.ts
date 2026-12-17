import { queryOptions } from "@tanstack/react-query"
import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { db } from "~/db"

/** Scanner-derived defaults prefilled when a known scanner is picked. */
type ScannerDefaults = { SCANRES: string; SCANGAIN: string; SCANSOFT: string }

export type PlateMetadataSuggestions = {
  TELESCOPE: string[]
  INSTRUME: string[]
  DETECTOR: string[]
  OBSERVER: string[]
  SCANNER: string[]
  SCANSOFT: string[]
  SCANAUTH: string[]
  SCANCOL: string[]
  /** Per-scanner scan settings collected from other plates in the project. */
  scannerDefaults: Record<string, ScannerDefaults>
}

const SUGGESTED_FIELDS = [
  "TELESCOPE",
  "INSTRUME",
  "DETECTOR",
  "OBSERVER",
  "SCANNER",
  "SCANSOFT",
  "SCANAUTH",
  "SCANCOL",
] as const

const KNOWN_DETECTOR_EMULSIONS = ["IIIa-0", "103a-F3", "IIa-J"]

function distinct(values: string[]): string[] {
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  )
}

/**
 * Aggregates existing plate metadata values across every plate in the same
 * project, to power the autocomplete suggestions on the plate metadata form.
 * Computed once on form load.
 */
export const getPlateMetadataSuggestions = createServerFn()
  .validator(z.object({ plateId: z.string() }))
  .handler(async ({ data }): Promise<PlateMetadataSuggestions> => {
    const plate = await db.query.plate.findFirst({
      where: (plate, { eq }) => eq(plate.id, data.plateId),
      columns: { projectId: true },
    })
    if (!plate) throw new Error(`Plate with id ${data.plateId} not found`)

    const plates = await db.query.plate.findMany({
      where: (p, { eq }) => eq(p.projectId, plate.projectId),
      columns: {
        TELESCOPE: true,
        "TELESCOPE?": true,
        INSTRUME: true,
        "INSTRUME?": true,
        DETECTOR: true,
        "DETECTOR?": true,
        OBSERVER: true,
        "OBSERVER?": true,
        SCANNER: true,
        "SCANNER?": true,
        SCANRES: true,
        "SCANRES?": true,
        SCANGAIN: true,
        "SCANGAIN?": true,
        SCANSOFT: true,
        "SCANSOFT?": true,
        SCANAUTH: true,
        "SCANAUTH?": true,
        SCANCOL: true,
        "SCANCOL?": true,
      },
    })

    // A field marked as unknown isn't validated, so its leftover text can't be suggested
    const known = (field: (typeof SUGGESTED_FIELDS)[number]) =>
      plates.filter((p) => p[`${field}?`]).map((p) => p[field])

    const scannerDefaults: Record<string, ScannerDefaults> = {}
    for (const p of plates) {
      const scanner = p.SCANNER.trim()
      if (!scanner || !p["SCANNER?"]) continue
      let entry = scannerDefaults[scanner]
      if (!entry) {
        entry = { SCANRES: "", SCANGAIN: "", SCANSOFT: "" }
        scannerDefaults[scanner] = entry
      }
      // Unknown values aren't validated, so they can't be offered to another plate
      if (!entry.SCANRES && p["SCANRES?"] && p.SCANRES.trim()) entry.SCANRES = p.SCANRES
      if (!entry.SCANGAIN && p["SCANGAIN?"] && p.SCANGAIN.trim()) entry.SCANGAIN = p.SCANGAIN
      if (!entry.SCANSOFT && p["SCANSOFT?"] && p.SCANSOFT.trim()) entry.SCANSOFT = p.SCANSOFT
    }

    return {
      TELESCOPE: distinct(known("TELESCOPE")),
      INSTRUME: distinct(known("INSTRUME")),
      DETECTOR: distinct([...KNOWN_DETECTOR_EMULSIONS, ...known("DETECTOR")]),
      OBSERVER: distinct(known("OBSERVER")),
      SCANNER: distinct(known("SCANNER")),
      SCANSOFT: distinct(known("SCANSOFT")),
      SCANAUTH: distinct(known("SCANAUTH")),
      SCANCOL: distinct(known("SCANCOL")),
      scannerDefaults,
    }
  })

export const getPlateMetadataSuggestionsQueryOptions = (plateId: string) =>
  queryOptions({
    queryKey: ["plate", "metadata-suggestions", plateId],
    queryFn: () => getPlateMetadataSuggestions({ data: { plateId } }),
  })
  