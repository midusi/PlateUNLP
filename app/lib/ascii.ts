/**
 * FITS headers only admit printable ASCII, but the free-text metadata is stored
 * as the user types it. These helpers bridge both: the form uses them to accept
 * what can be converted, and the export uses them to convert it.
 */

/** Characters with an ASCII equivalent that Unicode normalisation does not produce. */
const REPLACEMENTS: [RegExp, string][] = [
  [/[“”„‟«»]/g, '"'],
  [/[‘’‚‛´]/g, "'"],
  [/[‐‑–—−]/g, "-"],
  [/¿/g, "?"],
  [/¡/g, "!"],
  [/°/g, " deg"],
]

const PRINTABLE_ASCII = /^[\x20-\x7E]*$/

/** Convert what has an ASCII equivalent; any other character is left in place. */
function transliterate(value: string): string {
  return REPLACEMENTS.reduce((text, [pattern, ascii]) => text.replace(pattern, ascii), value)
    .normalize("NFKD") // Split accented letters into base letter + combining mark, e.g. "á" -> "a" + accent.
    .replace(/[̀-ͯ]/g, "") // Remove the combining marks.
}

/** The first character of `value` that would be lost in ASCII, if any. */
export function findUnconvertibleCharacter(value: string): string | undefined {
  return [...value].find((character) => !PRINTABLE_ASCII.test(transliterate(character)))
}

/** `value` as printable ASCII; characters without an equivalent are dropped. */
export function toASCII(value: string | undefined): string {
  if (!value) return ""
  return transliterate(value).replace(/[^\x20-\x7E]/g, "")
}
