import type { SaveStatus } from "~/hooks/use-autosave"
import { cn } from "~/lib/utils"

const STATUS: Record<SaveStatus, { text: string; icon: string; className?: string }> = {
  invalid: {
    text: "Changes aren't being saved! Please fix the errors above",
    icon: "icon-[ph--warning-circle-bold]",
  },
  failed: {
    text: "Changes couldn't be saved",
    icon: "icon-[ph--warning-circle-bold]",
  },
  saving: {
    text: "Saving changes...",
    icon: "icon-[ph--spinner-bold]",
    className: "animate-spin",
  },
  saved: {
    text: "Settings saved on database",
    icon: "icon-[ph--cloud-arrow-up-bold]",
  },
}

export function CalibrationSaveStatus({ status }: { status: SaveStatus }) {
  const { text, icon, className } = STATUS[status]
  return (
    <p
      role="status"
      className={cn(
        "flex items-center text-muted-foreground text-xs italic",
        (status === "invalid" || status === "failed") && "text-destructive",
      )}
    >
      <span>{text}</span>
      <span className={cn("ml-1 size-3", icon, className)} />
    </p>
  )
}
