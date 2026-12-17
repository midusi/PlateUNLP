import type { SaveStatus } from "~/hooks/use-autosave"
import { cn } from "~/lib/utils"

/**
 * Alert next to the completion counter of a metadata form, visible while the form is collapsed.
 * Red when the changes aren't being saved, amber when there are fields left to fill in.
 */
export function MetadataHeaderAlert({ status, missing }: { status: SaveStatus; missing: number }) {
  const notSaved = status === "invalid" || status === "failed"
  if (!notSaved && missing === 0) return null

  const label = notSaved
    ? "Changes aren't being saved"
    : `${missing} ${missing === 1 ? "field is" : "fields are"} missing`

  return (
    <span title={label} className="flex">
      <span
        aria-hidden
        className={cn(
          "icon-[ph--warning-circle-bold] size-5",
          notSaved ? "text-destructive" : "text-amber-400",
        )}
      />
      <span className="sr-only">{label}</span>
    </span>
  )
}
