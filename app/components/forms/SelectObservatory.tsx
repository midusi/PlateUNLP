import { Combobox } from "@base-ui/react/combobox"
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query"
import { createServerFn } from "@tanstack/react-start"
import { matchSorter } from "match-sorter"
import { useMemo, useState } from "react"
import { Button } from "~/components/ui/button"
import { Input } from "~/components/ui/input"
import { db } from "~/db"
import { cn } from "~/lib/utils"
import { AddObservatoryModal } from "./AddObservatoryModal"

const getObservatories = createServerFn().handler(async () => {
  const observatories = await db.query.observatory.findMany({
    columns: { id: true, name: true, aliases: true },
    orderBy: (t, { asc, sql }) => asc(sql`lower(${t.name})`),
  })
  return observatories
})

export const getObservatoriesQueryOptions = () =>
  queryOptions({
    queryKey: ["observatory", "list"],
    queryFn: () => getObservatories(),
  })

type Observatory = Awaited<ReturnType<typeof getObservatories>>[number]

function AddObservatoryRow({ onClick }: { onClick: () => void }) {
  return (
    <div className="border-t p-1">
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm outline-hidden hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground"
      >
        <span className="icon-[ph--plus-bold] size-4 shrink-0" />
        Add observatory
      </button>
    </div>
  )
}
 
/**
 * Select an observatory from the list of available observatories (from the database).
 * It uses a popover with a command input to search and select an observatory.
 * If the one you need is missing, the last row of the list opens a form to add it.
 * @param value - The currently selected observatory ID.
 * @param setValue - Function to set the selected observatory ID.
 */
export function SelectObservatory({
  id,
  value,
  setValue,
}: {
  id?: string
  value: string
  setValue: (value: string) => void
}) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [searchValue, setSearchValue] = useState("")
  /** `null` = modal closed; otherwise the text to prefill the name with. */
  const [addModalName, setAddModalName] = useState<string | null>(null)

  const { data: observatories } = useQuery({
    ...getObservatoriesQueryOptions(),
    initialData: [],
  })

  const selectedValue = useMemo(
    () => observatories.find((o) => o.id === value) || null,
    [value, observatories],
  )

  const filteredItems = useMemo(() => {
    const query = searchValue.trim()
    if (!query) return observatories

    const results = matchSorter(observatories, query, {
      keys: [
        { key: "id", threshold: matchSorter.rankings.STARTS_WITH },
        { key: "name", threshold: matchSorter.rankings.CONTAINS },
        { key: "aliases", threshold: matchSorter.rankings.CONTAINS },
      ],
    })
    return results
  }, [searchValue, observatories])
 
  const openAddModal = () => {
    setAddModalName(searchValue.trim())
    setSearchValue("")
    setOpen(false)
  }

  return (
    <>
      <Combobox.Root
        open={open}
        onOpenChange={setOpen}
        filteredItems={filteredItems}
        value={selectedValue}
        onValueChange={(nextValue) => {
          if (!nextValue) return
          setValue(nextValue.id)
        }}
        inputValue={searchValue}
        onInputValueChange={setSearchValue}
      >
        <Combobox.Trigger
          id={id}
          render={
            <Button
              variant="outline"
              className="my-0.5 w-full min-w-0 justify-between bg-transparent font-normal"
            />
          }
        >
          <span className="truncate">
            <Combobox.Value>
              {(selectedValue) => (selectedValue ? selectedValue.name : "Search observatory...")}
            </Combobox.Value>
          </span>
          <Combobox.Icon className="icon-[ph--caret-up-down-bold] ml-2 size-4 shrink-0 opacity-50" />
        </Combobox.Trigger>
        <Combobox.Portal>
          <Combobox.Positioner align="start" sideOffset={4}>
            <Combobox.Popup className="data-[closed]:fade-out-0 data-[open]:fade-in-0 data-[closed]:zoom-out-95 data-[open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-50 w-(--anchor-width) origin-(--transform-origin) rounded-md border bg-popover p-0 text-popover-foreground shadow-md outline-hidden data-[closed]:animate-out data-[open]:animate-in">
              <div className="p-2">
                <Combobox.Input render={<Input placeholder="e.g. La Plata" />} />
              </div>
              <Combobox.Empty>
                <p className="px-2 py-4 text-center text-muted-foreground text-sm">
                  No observatories found.
                </p>
                <AddObservatoryRow onClick={openAddModal} />
              </Combobox.Empty>
              {/* The scroll lives here, not in the list, so the add row scrolls with the options and only shows at the very bottom. */}
              <div className="scrollbar-border max-h-[300px] scroll-py-2 overflow-y-auto overscroll-contain">
                <Combobox.List className="px-2 pb-2 empty:p-0">
                  {(observatory: Observatory) => (
                    <Combobox.Item
                      key={observatory.id}
                      value={observatory}
                      className={cn(
                        "relative flex cursor-default select-none items-center gap-2 rounded-md px-2 py-1 text-sm outline-hidden",
                        "data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
                        "data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground",
                      )}
                    >
                      <span className="grow">{observatory.name}</span>
                      <Combobox.ItemIndicator>
                        <span className="icon-[ph--check-circle-fill] pointer-events-none size-5 shrink-0 text-primary" />
                      </Combobox.ItemIndicator>
                    </Combobox.Item>
                  )}
                </Combobox.List>
                {filteredItems.length > 0 && <AddObservatoryRow onClick={openAddModal} />}
              </div>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
 
      {addModalName !== null && (
        <AddObservatoryModal
          initialName={addModalName}
          existingIds={observatories.map((o) => o.id)}
          onClose={() => setAddModalName(null)}
          onSucces={async (newId) => {
            // Refetch first so the new observatory is in the list when it gets selected.
            await queryClient.invalidateQueries({ queryKey: getObservatoriesQueryOptions().queryKey })
            setValue(newId)
            setAddModalName(null)
          }}
        />
      )}
    </>
  )
}
