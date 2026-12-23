import { useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Loader2, Plus, Tags } from 'lucide-react'
import { type FormEvent, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import { EmptyState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Status } from '@/components/ui/status'
import { FormAlert, TextField } from '@/features/auth/form-fields'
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
import { ActionButton, type Confirmation, ConfirmDialog, ConsoleHeading, ListState } from './parts'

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
  detailLabel: string
  detailHint?: string
  detailMax: number
  /** What deactivating does, said before it happens. */
  deactivation: (entry: Entry) => string
  create: (name: string, detail: string) => Promise<void>
  update: (
    id: string,
    change: { name?: string; detail?: string; active?: boolean }
  ) => Promise<void>
  reorder: (ids: string[]) => Promise<void>
}

const plural = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`

const CATEGORIES: Kind = {
  list: 'categories',
  title: 'Categories',
  noun: 'category',
  detailLabel: 'Short description (optional)',
  detailHint: 'Shown on the home page.',
  detailMax: 200,
  deactivation: (entry) =>
    `${entry.usage}. It leaves search and the home page and takes no new services. Active ones stay bookable; paused ones can’t be resumed.`,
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
}

const CITIES: Kind = {
  list: 'cities',
  title: 'Cities',
  noun: 'city',
  detailLabel: 'State (optional)',
  detailMax: 80,
  deactivation: (entry) =>
    `${entry.usage}. They keep it, but it leaves search and pros can’t newly choose it.`,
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
      returnTo: () => document.getElementById(editId(entry.id)),
      run: () => kind.update(entry.id, { active: false }),
    })

  return (
    <>
      <ConsoleHeading
        title={kind.title}
        action={
          <Button onClick={() => setEditing('new')}>
            <Plus aria-hidden="true" />
            Add {kind.noun}
          </Button>
        }
      />
      <div className="mt-8">
        <ListState query={query} label={kind.list}>
          {(entries) =>
            entries.length === 0 ? (
              <EmptyState icon={Tags} title={`No ${kind.list} yet`} />
            ) : (
              <EntryList kind={kind} entries={entries} onEdit={setEditing} />
            )
          }
        </ListState>
      </div>
      {editing ? (
        <EntryDialog
          kind={kind}
          entry={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDeactivate={askDeactivate}
        />
      ) : null}
      <ConfirmDialog request={confirmation} onClose={() => setConfirmation(null)} />
    </>
  )
}

type Direction = 'up' | 'down'

const editId = (id: string) => `edit-${id}`

function EntryList({
  kind,
  entries,
  onEdit,
}: {
  kind: Kind
  entries: Entry[]
  onEdit: (entry: Entry) => void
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
        variant="ghost"
        size="icon"
        className="size-11 text-muted-foreground"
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
      <ol className="divide-y border-y">
        {entries.map((entry, index) => (
          <li key={entry.id} className="flex items-center gap-3 py-2">
            <div className="flex flex-col sm:flex-row">
              {arrow(entry, index, 'up')}
              {arrow(entry, index, 'down')}
            </div>
            <div className="@2xl:grid min-w-0 flex-1 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_10rem] @2xl:items-center @2xl:gap-4">
              <div className="min-w-0">
                <p className="break-words font-semibold">{entry.name}</p>
                {entry.active ? null : <Status tone="muted">Deactivated</Status>}
              </div>
              {/* Held even when empty, so the columns stay in line. */}
              <p className="min-w-0 break-words text-muted-foreground text-sm">{entry.detail}</p>
              <p className="text-muted-foreground text-sm">{entry.usage}</p>
            </div>
            <Button
              id={editId(entry.id)}
              variant="link"
              className="h-11 px-0"
              aria-label={`Edit ${entry.name}`}
              onClick={() => onEdit(entry)}
            >
              Edit
            </Button>
          </li>
        ))}
      </ol>
    </>
  )
}

/** Adds an entry, or renames, describes, deactivates or brings back one. */
function EntryDialog({
  kind,
  entry,
  onClose,
  onDeactivate,
}: {
  kind: Kind
  entry: Entry | null
  onClose: () => void
  onDeactivate: (entry: Entry) => void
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
        // A new entry has nothing to describe.
        {...(entry ? {} : { 'aria-describedby': undefined })}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          opener.current?.focus()
        }}
      >
        <DialogTitle>{entry ? `Edit ${entry.name}` : `Add a ${kind.noun}`}</DialogTitle>
        {entry ? <DialogDescription>Past bookings keep the old name.</DialogDescription> : null}
        <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-5 grid gap-5">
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
            {entry?.active ? (
              <Button
                type="button"
                variant="link"
                className="h-11 px-0 text-destructive sm:mr-auto"
                disabled={save.isPending}
                onClick={() => {
                  onClose()
                  onDeactivate(entry)
                }}
              >
                Deactivate
              </Button>
            ) : entry ? (
              <ActionButton
                variant="link"
                className="h-11 px-0 sm:mr-auto"
                action={async () => {
                  await kind.update(entry.id, { active: true })
                  onClose()
                }}
                done={`${entry.name} is active again.`}
                label={`Activate ${entry.name}`}
              >
                Activate
              </ActionButton>
            ) : null}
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
