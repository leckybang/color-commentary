import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ListPlus, ArrowLeft, ArrowUp, ArrowDown, Trash2, Check, Pencil, X, ListOrdered } from 'lucide-react'
import { useLists, listItemKey } from '../hooks/useLists'
import { useCatalog } from '../hooks/useCatalog'
import CoverArt from '../components/common/CoverArt'
import Modal from '../components/common/Modal'
import MediaPickerInput from '../components/common/MediaPickerInput'
import FriendItemLightbox from '../components/FriendItemLightbox'
import { MEDIA_TYPES, getMediaColor } from '../utils/filterUtils'

const STARTERS = ['Reality TV', 'Booker Prize nominees', 'Comfort rewatches', 'Books that wrecked me']

function ListForm({ initial = { name: '', description: '' }, onSave, onCancel, saveLabel }) {
  const [name, setName] = useState(initial.name)
  const [description, setDescription] = useState(initial.description)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (name.trim()) onSave({ name, description })
      }}
      className="space-y-3"
    >
      <div>
        <label className="block text-sm font-medium text-text-secondary mb-1.5" htmlFor="list-name">Name</label>
        <input
          id="list-name"
          autoFocus
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          placeholder="Reality TV, Booker nominees..."
          className="w-full bg-bg-tertiary border border-border rounded-lg px-4 py-2.5 text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-primary"
        />
        {!initial.name && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {STARTERS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setName(s)}
                className="text-xs px-2.5 py-1 rounded-full bg-bg-tertiary text-text-secondary hover:bg-bg-hover"
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>
      <div>
        <label className="block text-sm font-medium text-text-secondary mb-1.5" htmlFor="list-desc">Description <span className="text-text-muted font-normal">(optional)</span></label>
        <textarea
          id="list-desc"
          value={description}
          maxLength={500}
          rows={2}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What ties these together?"
          className="w-full bg-bg-tertiary border border-border rounded-lg px-4 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-primary resize-none"
        />
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onCancel} className="px-4 py-2 rounded-full text-sm text-text-secondary hover:bg-bg-hover">Cancel</button>
        <button
          type="submit"
          disabled={!name.trim()}
          className="px-5 py-2 rounded-full text-sm font-bold bg-accent-primary text-white hover:bg-accent-hover disabled:opacity-40"
        >
          {saveLabel}
        </button>
      </div>
    </form>
  )
}

function CoverStack({ items }) {
  const covers = items.slice(0, 4)
  if (covers.length === 0) {
    return (
      <div className="w-full aspect-[4/3] rounded-xl bg-bg-tertiary flex items-center justify-center">
        <ListOrdered size={28} className="text-text-muted/50" />
      </div>
    )
  }
  return (
    <div className="w-full aspect-[4/3] rounded-xl bg-bg-tertiary overflow-hidden grid grid-cols-4 gap-0.5 p-1.5 items-center">
      {covers.map((it) => (
        <CoverArt key={it.key} title={it.title} type={it.type} creator={it.creator} coverUrl={it.coverUrl} size="md" />
      ))}
    </div>
  )
}

function ListsIndex({ lists, onCreate }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h1 className="text-2xl font-bold text-text-primary">Lists</h1>
        <button
          onClick={onCreate}
          className="flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold"
          style={{ backgroundColor: 'var(--color-nav-bg)', color: 'var(--color-nav-text)', boxShadow: '3px 3px 0 var(--color-accent-primary)' }}
        >
          <ListPlus size={15} /> New list
        </button>
      </div>
      <p className="text-sm text-text-secondary mb-6">Group anything: a genre, a prize longlist, a running ranking. Lists can hold things you haven't logged yet.</p>

      {lists.length === 0 ? (
        <div className="ink-card bg-bg-secondary rounded-2xl p-8 text-center">
          <ListOrdered size={28} className="mx-auto text-text-muted/50 mb-3" />
          <p className="text-text-secondary mb-4">No lists yet. Start one for your guilty pleasures, an awards slate, or your all-time top ten.</p>
          <button onClick={onCreate} className="text-sm font-bold text-accent-primary hover:underline">Make your first list</button>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {lists.map((l) => (
            <Link key={l.id} to={`/lists/${l.id}`} className="ink-card bg-bg-secondary rounded-2xl p-3 hover:bg-bg-hover/40 transition-colors">
              <CoverStack items={l.items} />
              <p className="font-semibold text-text-primary mt-2 truncate" style={{ fontFamily: 'var(--font-heading)' }}>{l.name}</p>
              <p className="text-xs text-text-muted">{l.items.length} {l.items.length === 1 ? 'title' : 'titles'}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

function ListDetail({ list, api, catalog }) {
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [addType, setAddType] = useState('tv')
  const [query, setQuery] = useState('')
  const [detailItem, setDetailItem] = useState(null)
  const [flash, setFlash] = useState('')

  const logged = useMemo(() => {
    const m = new Map()
    catalog.items.forEach((i) => m.set(listItemKey(i), i))
    return m
  }, [catalog.items])

  const inCatalog = (title, type) => logged.has(listItemKey({ title, type }))

  const handlePick = (result) => {
    const item = result.kind === 'text' ? { title: result.title, type: addType } : { ...result, type: result.type || addType }
    const ok = api.addToList(list.id, item)
    setFlash(ok ? `Added ${item.title}` : `${item.title} is already on this list`)
    setTimeout(() => setFlash(''), 2200)
    setQuery('')
  }

  return (
    <div>
      <Link to="/lists" className="inline-flex items-center gap-1 text-sm text-text-secondary hover:text-text-primary mb-4">
        <ArrowLeft size={14} /> All lists
      </Link>

      <div className="flex items-start justify-between gap-3 mb-1">
        <h1 className="text-2xl md:text-3xl font-extrabold text-text-primary tracking-tight">{list.name}</h1>
        <div className="flex items-center gap-1 shrink-0">
          <button onClick={() => setEditing(true)} className="p-2 rounded-lg text-text-secondary hover:bg-bg-hover" title="Rename">
            <Pencil size={16} />
          </button>
          <button
            onClick={() => {
              if (!confirmDelete) return setConfirmDelete(true)
              api.deleteList(list.id)
              navigate('/lists')
            }}
            className={`flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium ${confirmDelete ? 'bg-accent-movies text-white' : 'text-accent-movies hover:bg-accent-movies/10'}`}
          >
            <Trash2 size={14} /> {confirmDelete ? 'Really delete?' : ''}
          </button>
        </div>
      </div>
      {list.description && <p className="text-text-secondary mb-2">{list.description}</p>}
      <p className="text-xs text-text-muted mb-5">
        {list.items.length} {list.items.length === 1 ? 'title' : 'titles'}
        {list.items.length > 0 && ` · ${list.items.filter((it) => inCatalog(it.title, it.type)).length} in your log`}
      </p>

      {/* Add to list */}
      <div className="ink-card bg-bg-secondary rounded-2xl p-4 mb-6">
        <div className="flex gap-1.5 mb-3">
          {MEDIA_TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => setAddType(t.value)}
              className="flex-1 py-1.5 rounded-lg text-xs font-bold border-[1.5px] transition-all"
              style={{
                color: t.color,
                backgroundColor: `color-mix(in srgb, ${t.color} ${addType === t.value ? 22 : 8}%, var(--color-bg-secondary))`,
                borderColor: addType === t.value ? `color-mix(in srgb, ${t.color} 55%, transparent)` : 'transparent',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <MediaPickerInput
          value={query}
          onChange={setQuery}
          onPick={handlePick}
          placeholder="Search to add to this list..."
          preferredTypes={[addType]}
        />
        <p className="text-xs text-text-muted mt-2 min-h-[1rem]">{flash}</p>
      </div>

      {/* Items */}
      {list.items.length === 0 ? (
        <p className="text-sm text-text-muted italic text-center py-6">Empty for now. Search above to add the first one.</p>
      ) : (
        <ol className="space-y-2">
          {list.items.map((it, idx) => {
            const own = logged.get(listItemKey(it))
            return (
              <li key={it.key} className="ink-card bg-bg-secondary rounded-xl p-2.5 flex items-center gap-3">
                <span className="text-lg font-extrabold text-text-muted w-7 text-center shrink-0" style={{ fontFamily: 'var(--font-heading)' }}>{idx + 1}</span>
                <button onClick={() => setDetailItem({ ...it, sourceLabel: `On your list: ${list.name}` })} className="flex items-center gap-3 flex-1 min-w-0 text-left">
                  <CoverArt title={it.title} type={it.type} creator={it.creator} coverUrl={it.coverUrl} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text-primary truncate">{it.title}</p>
                    <p className="text-xs truncate" style={{ color: own ? 'var(--color-status-finished)' : getMediaColor(it.type) }}>
                      {own ? (
                        <span className="inline-flex items-center gap-0.5"><Check size={11} /> In your log{own.rating > 0 ? ` · ★ ${own.rating}` : ''}</span>
                      ) : (
                        [it.creator, it.year].filter(Boolean).join(' · ') || 'Not logged yet'
                      )}
                    </p>
                  </div>
                </button>
                <div className="flex items-center shrink-0">
                  <button onClick={() => api.moveInList(list.id, it.key, -1)} disabled={idx === 0} className="p-1.5 rounded-md text-text-muted hover:bg-bg-hover disabled:opacity-25" title="Move up">
                    <ArrowUp size={14} />
                  </button>
                  <button onClick={() => api.moveInList(list.id, it.key, 1)} disabled={idx === list.items.length - 1} className="p-1.5 rounded-md text-text-muted hover:bg-bg-hover disabled:opacity-25" title="Move down">
                    <ArrowDown size={14} />
                  </button>
                  <button onClick={() => api.removeFromList(list.id, it.key)} className="p-1.5 rounded-md text-text-muted hover:text-accent-movies hover:bg-bg-hover" title="Remove from list">
                    <X size={14} />
                  </button>
                </div>
              </li>
            )
          })}
        </ol>
      )}

      <Modal isOpen={editing} onClose={() => setEditing(false)} title="Edit list">
        <ListForm
          initial={{ name: list.name, description: list.description }}
          saveLabel="Save"
          onCancel={() => setEditing(false)}
          onSave={(vals) => {
            api.updateList(list.id, { name: vals.name.trim(), description: vals.description.trim() })
            setEditing(false)
          }}
        />
      </Modal>

      <FriendItemLightbox
        item={detailItem}
        isOpen={!!detailItem}
        onClose={() => setDetailItem(null)}
        addItem={catalog.addItem}
        inCatalog={inCatalog}
      />
    </div>
  )
}

export default function Lists() {
  const { listId } = useParams()
  const navigate = useNavigate()
  const api = useLists()
  const catalog = useCatalog()
  const [creating, setCreating] = useState(false)

  const list = listId ? api.lists.find((l) => l.id === listId) : null

  return (
    <div>
      {listId ? (
        list ? (
          <ListDetail list={list} api={api} catalog={catalog} />
        ) : (
          <div className="text-center py-16">
            <p className="text-text-secondary mb-3">{api.loading ? 'Loading…' : "That list doesn't exist anymore."}</p>
            <Link to="/lists" className="text-sm text-accent-primary hover:underline">Back to your lists</Link>
          </div>
        )
      ) : (
        <ListsIndex lists={api.lists} onCreate={() => setCreating(true)} />
      )}

      <Modal isOpen={creating} onClose={() => setCreating(false)} title="New list">
        <ListForm
          saveLabel="Create list"
          onCancel={() => setCreating(false)}
          onSave={(vals) => {
            const created = api.createList(vals)
            setCreating(false)
            navigate(`/lists/${created.id}`)
          }}
        />
      </Modal>
    </div>
  )
}
