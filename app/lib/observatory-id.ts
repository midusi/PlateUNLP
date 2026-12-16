/**
 * Derives the observatory `id` from its name, in the same style as the seeded catalog
 * (`mars_hill`, `lho_4k`): lowercase, no diacritics, words joined with `_`.
 * Returns "" when nothing usable is left (e.g. a name made only of symbols).
 */
export function deriveObservatoryId(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
}
