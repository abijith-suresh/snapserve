import { useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Loader2, Plus, Tags } from 'lucide-react'
import { type FormEvent, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import { EmptyState } from '@/components/states/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { FormAlert, TextField } from '@/features/auth/form-fields'
import { categoryIcon } from '@/features/catalog/categories'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { api } from '@/shared/api/client'
import {
  type AdminCategory,
  type AdminCity,
  adminKeys,
  failureMessage,
  fieldErrorOf,
  send,
  useAdminAction,
  useAdminCategories,
  useAdminCities,
} from './api'
import { ActionButton, type Confirmation, ConfirmDialog, ListState, PageHeading } from './parts'

/** A category or a city, reduced to what managing one needs. */
interface Entry {
  id: string
  slug: string
  name: string
  /** A category's description, or a city's state. */
  detail?: string
  active: boolean
  /** How much already uses it, in words. */
  usage: string
}

interface Kind {
  /** The query key part, and the list's name. */
  list: 'categories' | 'cities'
  title: string
  noun: string
  lead: string
  detailLabel: string
  detailHint: string
  detailMax: number
  /** What deactivating does, said before it happens. */
  deactivation: (entry: Entry) => string
  create: (name: string, detail: string) => Promise<void>
  update: (
    id: string,
    change: { name?: string; detail?: string; active?: boolean }
  ) => Promise<void>
  reorder: (ids: string[]) => Promise<void>
  icon?: (slug: string) => ReturnType<typeof categoryIcon>
}

const plural = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`

const CATEGORIES: Kind = {
  list: 'categories',
  title: 'Categories',
  noun: 'category',
  lead: 'The services people search by, in the order they see them.',
  detailLabel: 'Short description',
  detailHint: 'Optional. Shown under the name on the home page.',
  detailMax: 200,
  deactivation: (entry) =>
    `It leaves search filters and the home page, and no new services can be added to it. ${entry.usage} now. Active ones stay bookable; paused ones can’t be resumed until the category is active again or they move to another. Past bookings don’t change.`,
  create: (name, description) =>
    send(api.POST('/api/v1/admin/categories', { body: { name, description } })),
  update: (id, { name, detail, active }) =>
    send(
      api.PATCH('/api/v1/admin/categories/{id}', {
        params: { path: { id } },
        body: { name, description: detail, active },
      })
    ),
  reorder: (ids) => send(api.PUT('/api/v1/admin/categories/order', { body: { ids } })),
  icon: categoryIcon,
}

const CITIES: Kind = {
  list: 'cities',
  title: 'Cities',
  noun: 'city',
  lead: 'Where pros can work, in the order people see them.',
  detailLabel: 'State',
  detailHint: 'Optional.',
  detailMax: 80,
  deactivation: (entry) =>
    `It leaves search filters, and pros can’t newly choose it. ${entry.usage} now; they keep it until they remove it, and bookings don’t change.`,
  create: (name, state) => send(api.POST('/api/v1/admin/cities', { body: { name, state } })),
  update: (id, { name, detail, active }) =>
    send(
      api.PATCH('/api/v1/admin/cities/{id}', {
        params: { path: { id } },
        body: { name, state: detail, active },
      })
    ),
  reorder: (ids) => send(api.PUT('/api/v1/admin/cities/order', { body: { ids } })),
}

export function CategoriesPage() {
  const categories = useAdminCategories()
  const entries = categories.data?.map((item: AdminCategory) => ({
    ...item,
    detail: item.description,
    usage: `${plural(item.serviceCount, 'service')} use${item.serviceCount === 1 ? 's' : ''} it`,
  }))
  return <CatalogPage kind={CATEGORIES} query={{ ...categories, data: entries }} />
}

export function CitiesPage() {
  const cities = useAdminCities()
  const entries = cities.data?.map((item: AdminCity) => ({
    ...item,
    detail: item.state,
    usage: `${plural(item.proCount, 'pro')} work${item.proCount === 1 ? 's' : ''} there`,
  }))
  return <CatalogPage kind={CITIES} query={{ ...cities, data: entries }} />
}

function CatalogPage({
  kind,
  query,
}: {
  kind: Kind
  query: {
    data: Entry[] | undefined
    isError: boolean
    isFetching: boolean
    refetch: () => unknown
  }
}) {
  const [editing, setEditing] = useState<Entry | 'new' | null>(null)
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)

  const askDeactivate = (entry: Entry) =>
    setConfirmation({
      title: `Deactivate ${entry.name}?`,
      description: <p>{kind.deactivation(entry)}</p>,
      confirm: 'Deactivate',
      sending: 'Deactivating…',
      done: `${entry.name} is deactivated.`,
      run: () => kind.update(entry.id, { active: false }),
    })

  return (
    <>
      <PageHeading title={kind.title} lead={kind.lead} />
      <div className="mt-6">
        <Button onClick={() => setEditing('new')}>
          <Plus aria-hidden="true" />
          Add {kind.noun}
        </Button>
      </div>
      <div className="mt-6">
        <ListState query={query} label={kind.list}>
          {(entries) =>
            entries.length === 0 ? (
              <EmptyState
                icon={Tags}
                title={`No ${kind.list} yet`}
                description={<p>Add the first one to start.</p>}
              />
            ) : (
              <EntryList
                kind={kind}
                entries={entries}
                onEdit={setEditing}
                onDeactivate={askDeactivate}
              />
            )
          }
        </ListState>
      </div>
      {editing ? (
        <EntryDialog
          kind={kind}
          entry={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <ConfirmDialog request={confirmation} onClose={() => setConfirmation(null)} />
    </>
  )
}

type Direction = 'up' | 'down'

function EntryList({
  kind,
  entries,
  onEdit,
  onDeactivate,
}: {
  kind: Kind
  entries: Entry[]
  onEdit: (entry: Entry) => void
  onDeactivate: (entry: Entry) => void
}) {
  const account = useSignedInAccount()
  const queryClient = useQueryClient()
  const key = [...adminKeys.all(account.id), kind.list]
  // Shows the new order at once, and puts the old one back if the change is refused or never sent.
  const reorder = useAdminAction(async (ids: string[]) => {
    await queryClient.cancelQueries({ queryKey: key })
    const before = queryClient.getQueryData<{ id: string }[]>(key)
    queryClient.setQueryData<{ id: string }[]>(key, (items) =>
      items ? ids.flatMap((id) => items.filter((item) => item.id === id)) : items
    )
    try {
      await kind.reorder(ids)
    } catch (error) {
      queryClient.setQueryData(key, before)
      throw error
    }
  })
  const [announcement, setAnnouncement] = useState('')
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const moved = useRef<{ id: string; direction: Direction } | null>(null)

  // Moving a row can take focus off its button, and the button is no use once the row hits an end.
  useEffect(() => {
    const last = moved.current
    if (!last) return
    const index = entries.findIndex((entry) => entry.id === last.id)
    const atEnd = last.direction === 'up' ? index === 0 : index === entries.length - 1
    const direction = atEnd ? (last.direction === 'up' ? 'down' : 'up') : last.direction
    buttons.current.get(`${last.id}:${direction}`)?.focus()
    moved.current = null
  }, [entries])

  async function move(index: number, direction: Direction) {
    const target = direction === 'up' ? index - 1 : index + 1
    const entry = entries[index]
    if (reorder.isPending || !entry || target < 0 || target >= entries.length) return
    const ids = entries.map((item) => item.id)
    ids.splice(index, 1)
    ids.splice(target, 0, entry.id)
    moved.current = { id: entry.id, direction }

    try {
      await reorder.mutateAsync(ids)
      setAnnouncement(`${entry.name} moved to position ${target + 1} of ${entries.length}.`)
    } catch (error) {
      // The row goes back, so the focus has to follow it again.
      moved.current = { id: entry.id, direction }
      toast.error(failureMessage(error))
    }
  }

  const arrow = (entry: Entry, index: number, direction: Direction) => {
    const end = direction === 'up' ? index === 0 : index === entries.length - 1
    const Icon = direction === 'up' ? ArrowUp : ArrowDown
    return (
      <Button
        variant="outline"
        size="icon"
        ref={(node) => {
          const key = `${entry.id}:${direction}`
          if (node) buttons.current.set(key, node)
          else buttons.current.delete(key)
        }}
        aria-label={`Move ${entry.name} ${direction}`}
        disabled={end}
        aria-disabled={reorder.isPending || undefined}
        onClick={() => void move(index, direction)}
      >
        <Icon aria-hidden="true" />
      </Button>
    )
  }

  return (
    <>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <ol className="divide-y rounded-xl border bg-card">
        {entries.map((entry, index) => {
          const Icon = kind.icon?.(entry.slug)
          return (
            <li key={entry.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
              <div className="flex flex-col gap-1 sm:flex-row">
                {arrow(entry, index, 'up')}
                {arrow(entry, index, 'down')}
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {Icon ? (
                    <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
                  ) : null}
                  {entry.name}
                  {entry.active ? null : <Badge variant="secondary">Deactivated</Badge>}
                </p>
                {entry.detail ? (
                  <p className="text-muted-foreground text-sm">{entry.detail}</p>
                ) : null}
                <p className="text-muted-foreground text-sm">{entry.usage}</p>
                <p className="break-words text-muted-foreground text-sm">Link name: {entry.slug}</p>
              </div>
              <div className="flex w-full justify-end gap-2 sm:w-auto">
                <Button
                  variant="outline"
                  aria-label={`Edit ${entry.name}`}
                  onClick={() => onEdit(entry)}
                >
                  Edit
                </Button>
                {entry.active ? (
                  <Button
                    variant="outline"
                    aria-label={`Deactivate ${entry.name}`}
                    onClick={() => onDeactivate(entry)}
                  >
                    Deactivate
                  </Button>
                ) : (
                  <ActionButton
                    variant="outline"
                    action={() => kind.update(entry.id, { active: true })}
                    done={`${entry.name} is active again.`}
                    label={`Activate ${entry.name}`}
                  >
                    Activate
                  </ActionButton>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </>
  )
}

/** Adds an entry, or renames and describes one. */
function EntryDialog({
  kind,
  entry,
  onClose,
}: {
  kind: Kind
  entry: Entry | null
  onClose: () => void
}) {
  const [name, setName] = useState(entry?.name ?? '')
  const [detail, setDetail] = useState(entry?.detail ?? '')
  const save = useAdminAction(() =>
    entry ? kind.update(entry.id, { name, detail }) : kind.create(name, detail)
  )
  const nameId = useId()
  const detailId = useId()
  const opener = useRef(document.activeElement as HTMLElement | null)
  const nameError = fieldErrorOf(save.error, 'name')
  const detailKey = kind.list === 'categories' ? 'description' : 'state'
  const detailError = fieldErrorOf(save.error, detailKey)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (save.isPending) return
    try {
      await save.mutateAsync()
      toast.success(entry ? 'Saved.' : `Added ${name.trim()}.`)
      onClose()
    } catch (error) {
      if (fieldErrorOf(error, 'name')) document.getElementById(nameId)?.focus()
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open || save.isPending ? undefined : onClose())}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          opener.current?.focus()
        }}
      >
        <DialogTitle>{entry ? `Edit ${entry.name}` : `Add a ${kind.noun}`}</DialogTitle>
        <DialogDescription>
          {entry
            ? 'Renaming keeps its links working. Past bookings keep the old name.'
            : 'It goes to the end of the list and is offered straight away.'}
        </DialogDescription>
        <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-5 grid gap-4">
          {save.isError && !nameError && !detailError ? (
            <FormAlert>{failureMessage(save.error)}</FormAlert>
          ) : null}
          <TextField
            id={nameId}
            label="Name"
            maxLength={80}
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={nameError}
          />
          <TextField
            id={detailId}
            label={kind.detailLabel}
            hint={kind.detailHint}
            maxLength={kind.detailMax}
            autoComplete="off"
            value={detail}
            onChange={(event) => setDetail(event.target.value)}
            error={detailError}
          />
          <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
              {save.isPending ? 'Saving…' : entry ? 'Save' : `Add ${kind.noun}`}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
