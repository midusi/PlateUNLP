import { matchSorter } from "match-sorter"
import { useMemo, useState } from "react"
import { z } from "zod"
import { Button } from "~/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "~/components/ui/field"
import { Input } from "~/components/ui/input"
import { useAppForm } from "~/hooks/use-app-form"
import { notifyError, notifySucces } from "~/lib/notifications"
import { deriveObservatoryId } from "~/lib/observatory-id"
import { cn } from "~/lib/utils"
import { addObservatory } from "~/routes/_app/-actions/add-observatory"

interface AddObservatoryModalProps {
  onSucces: (newObservatoryId: string) => void | Promise<void>
  onClose: () => void
  existingIds: string[]
  initialName?: string
}

const TIME_ZONES = Intl.supportedValuesOf("timeZone")

/**
 * Searchable time zone list rendered inline inside the modal (no popover), because a floating
 * popover opened from inside a Dialog did not open. The value is the exact IANA string.
 */
function TimeZonePicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(false)

  const results = useMemo(() => {
    // IANA names use "_" instead of spaces ("Buenos_Aires"), so accept either when searching.
    const q = query.trim().replaceAll(" ", "_")
    if (!q) return TIME_ZONES
    return matchSorter(TIME_ZONES, q, { threshold: matchSorter.rankings.CONTAINS })
  }, [query])

  const select = (tz: string) => {
    onChange(tz)
    setQuery("")
    setOpen(false)
  }

  return (
    <div
      className="flex flex-col gap-1"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setOpen(false)
          setQuery("")
        }
      }}
    >
      <Input
        role="combobox"
        aria-expanded={open}
        value={open ? query : value}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        placeholder={open && value ? value : "Search, e.g. Buenos Aires"}
      />
      {open && (
        <div
          role="listbox"
          aria-label="Time zones"
          onMouseDown={(e) => e.preventDefault()}
          className="scrollbar-border max-h-40 overflow-y-auto rounded-md border"
        >
          {results.length === 0 ? (
            <p className="px-2 py-4 text-center text-muted-foreground text-sm">
              No time zones found.
            </p>
          ) : (
            results.map((tz) => (
              <button
                key={tz}
                type="button"
                role="option"
                aria-selected={tz === value}
                onClick={() => select(tz)}
                className={cn(
                  "flex w-full items-center gap-2 px-2 py-1 text-left text-sm outline-hidden hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent",
                  tz === value && "bg-accent text-accent-foreground",
                )}
              >
                <span className="grow truncate">{tz}</span>
                {tz === value && (
                  <span className="icon-[ph--check-circle-fill] size-4 shrink-0 text-primary" />
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}

function createAddObservatoryFormSchema(existingIds: string[]) {
  return z
    .object({
      name: z.string().trim().min(1, "Name is required."),
      latitude: z
        .number("Required.")
        .min(-90, "Must be between -90 and 90.")
        .max(90, "Must be between -90 and 90."),
      longitude: z
        .number("Required.")
        .min(-180, "Must be between -180 and 180.")
        .max(180, "Must be between -180 and 180."),
      elevation: z.number("Required."),
      timezone: z.string().min(1, "Select a time zone."),
      aliases: z.string(),
    })
    .refine((v) => v.name.trim() === "" || deriveObservatoryId(v.name) !== "", {
      path: ["name"],
      message: "The name must contain letters or numbers.",
    })
    .refine((v) => !existingIds.includes(deriveObservatoryId(v.name)), {
      path: ["name"],
      message: "An observatory with this name already exists.",
    })
}

export function AddObservatoryModal({
  onClose,
  onSucces,
  existingIds,
  initialName = "",
}: AddObservatoryModalProps) {
  const schema = useMemo(() => createAddObservatoryFormSchema(existingIds), [existingIds])

  const form = useAppForm({
    defaultValues: {
      name: initialName,
      latitude: Number.NaN,
      longitude: Number.NaN,
      elevation: Number.NaN,
      timezone: "",
      aliases: "",
    },
    validators: { onChange: schema, onMount: schema },
    onSubmit: async ({ value }) => {
      try {
        const id = deriveObservatoryId(value.name)
        await addObservatory({
          data: {
            id,
            name: value.name.trim(),
            latitude: value.latitude,
            longitude: value.longitude,
            elevation: value.elevation,
            timezone: value.timezone,
            aliases: value.aliases
              .split(",")
              .map((a) => a.trim())
              .filter(Boolean),
          },
        })
        notifySucces("Observatory added")
        await onSucces(id)
      } catch (error) {
        // The dialog stays open, so nothing typed is lost.
        notifyError("Failed to add observatory", error)
      }
    },
  })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add observatory</DialogTitle>
          <DialogDescription>
            Its time zone, longitude and latitude are used to compute the plate metadata.
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-4">
          <form.AppField name="name">
            {(field) => (
              <field.TextField label="Name" placeholder="e.g. Observatorio de La Plata" />
            )}
          </form.AppField>
          <div className="grid grid-cols-2 items-start gap-4">
            <form.AppField name="latitude">
              {(field) => <field.NumberField label="Latitude (°)" allowEmpty decimals={4} />}
            </form.AppField>
            <form.AppField name="longitude">
              {(field) => <field.NumberField label="Longitude (°)" allowEmpty decimals={4} />}
            </form.AppField>
          </div>
          <form.AppField name="elevation">
            {(field) => <field.NumberField label="Elevation (m)" allowEmpty decimals={1} />}
          </form.AppField>
          <form.Field name="timezone">
            {(field) => (
              <Field>
                <FieldLabel>Time zone</FieldLabel>
                <TimeZonePicker value={field.state.value} onChange={field.handleChange} />
                {field.state.meta.errors[0] && (
                  <FieldError>{field.state.meta.errors[0].message}</FieldError>
                )}
              </Field>
            )}
          </form.Field>
          <form.AppField name="aliases">
            {(field) => (
              <field.TextField
                label="Aliases (optional)"
                description="Alternative names, separated by commas."
              />
            )}
          </form.AppField>
        </div>
        <DialogFooter className="sm:justify-between">
          <form.Subscribe selector={(state) => [state.isValid, state.isSubmitting]}>
            {([isValid, isSubmitting]) => (
              <>
                <Button onClick={onClose} variant="outline" disabled={isSubmitting}>
                  Cancel
                </Button>
                <Button onClick={() => form.handleSubmit()} disabled={!isValid || isSubmitting}>
                  {isSubmitting ? (
                    <span className="icon-[ph--spinner-bold] size-3 animate-spin" />
                  ) : (
                    <span>Save</span>
                  )}
                </Button>
              </>
            )}
          </form.Subscribe>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
