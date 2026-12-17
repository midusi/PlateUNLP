import type { SaveStatus } from "~/hooks/use-autosave"
import { cn } from "~/lib/utils"

const STATUS: Record<SaveStatus, { text: string; icon: string }> = {
  invalid: {
    text: "Changes aren't being saved! Please fix the errors above",
    icon: "icon-[ph--warning-circle-bold]",
  },
  failed: {
    text: "The last changes could not be saved",
    icon: "icon-[ph--warning-circle-bold]",
  },
  saving: { text: "Saving changes...", icon: "icon-[ph--spinner-bold] animate-spin" },
  saved: { text: "Metadata saved on database", icon: "icon-[ph--cloud-arrow-up-bold]" },
}

export function MetadataSaveStatus({ status }: { status: SaveStatus }) {
  const { text, icon } = STATUS[status]
  return (
    <p
      role="status"
      className={cn(
        "flex items-center text-muted-foreground text-xs italic",
        (status === "invalid" || status === "failed") && "text-destructive",
      )}
    >
      <span>{text}</span>
      <span className={cn("ml-1 size-3", icon)} />
    </p>
  )
}
