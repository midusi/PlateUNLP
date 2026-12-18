import { Link } from "@tanstack/react-router"
import type { BoundingBox } from "~/components/BoundingBoxer"
import { Button } from "~/components/ui/button"

/** Side panel of the plate page: one row per observation box, to rename it or open it. */
export function ObservationsPanel({
  boundingBoxes,
  onRename,
}: {
  boundingBoxes: BoundingBox[]
  /** Returns false if the name was rejected. */
  onRename: (boundingBox: BoundingBox, name: string) => boolean
}) {
  return (
    <aside className="flex max-h-80 shrink-0 flex-col border-t lg:max-h-none lg:w-36 lg:border-t-0 lg:border-l">
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {boundingBoxes.map((box) => {
          const name = box.label ?? ""

          return (
            <li key={box.id} className="flex h-12 shrink-0 items-center gap-2 border-b px-2">
              <span
                className="size-2.5 shrink-0 rounded-xs"
                style={{ backgroundColor: box.color }}
              />
              <input
                // A new name from outside (or a rejected one) resets the field
                key={name}
                className="min-w-0 flex-1 truncate rounded-xs bg-transparent text-sm hover:bg-olive-100 focus:bg-background"
                aria-label="Observation name"
                defaultValue={name}
                onFocus={(e) => {
                  // Clicks on the plate image do not move the focus by themselves
                  const input = e.currentTarget
                  const blurOnOutside = (event: PointerEvent) => {
                    if (event.target !== input) setTimeout(() => input.blur(), 0)
                  }
                  document.addEventListener("pointerdown", blurOnOutside)
                  input.addEventListener(
                    "blur",
                    () => document.removeEventListener("pointerdown", blurOnOutside),
                    { once: true },
                  )
                }}
                onBlur={(e) => {
                  const value = e.currentTarget.value
                  if (value === name) return
                  if (!value.trim() || !onRename(box, value)) e.currentTarget.value = name
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur()
                }}
              />
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={`Open ${name}`}
                title="Continue"
                render={
                  <Link to="/observation/$observationId" params={{ observationId: box.id }} />
                }
              >
                <span className="icon-[ph--arrow-right-bold]" />
              </Button>
            </li>
          )
        })}
      </ul>

      {boundingBoxes.length === 0 && (
        <p className="p-2 text-olive-500 text-sm">
          No observations yet. Draw a box or use Autodetect.
        </p>
      )}
    </aside>
  )
}
