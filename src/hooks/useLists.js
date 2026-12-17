import { useState, useEffect, useRef, useCallback } from 'react'
import { useAuth } from './useAuth'
import { supabase, shouldSync, isRealUuid } from '../lib/syncToSupabase'

/**
 * Your own lists ("Reality TV", "Booker nominees"). Each list holds its own
 * snapshots of titles (title, creator, type, cover, year), so a list can hold
 * things you haven't logged yet, and deleting a log entry never empties a
 * list. Whether you've logged something is looked up live by title + type.
 *
 * Mirrors useCatalog: localStorage first, Supabase behind it for real
 * accounts. If the user_lists table isn't there (a migration not yet
 * applied), lists quietly stay local instead of erroring.
 */

function fromDb(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description || '',
    items: Array.isArray(row.items) ? row.items : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function toDb(list, userId) {
  return {
    id: list.id,
    user_id: userId,
    name: list.name,
    description: list.description || '',
    items: list.items || [],
    updated_at: new Date().toISOString(),
  }
}

export function listItemKey(it) {
  return `${it.type}:${(it.title || '').trim().toLowerCase()}`
}

function snapshot(it) {
  return {
    key: crypto.randomUUID(),
    title: it.title || '',
    creator: it.creator || '',
    type: it.type,
    coverUrl: it.coverUrl || '',
    year: it.year || '',
    addedAt: new Date().toISOString(),
  }
}

export function useLists() {
  const { user } = useAuth()
  const [lists, setLists] = useState([])
  const [loading, setLoading] = useState(true)
  const listsRef = useRef(lists)
  const remoteOk = useRef(true)

  const storageKey = user ? `cc_lists_${user.uid}` : null
  const canSync = shouldSync(user)

  const commit = useCallback((next) => {
    listsRef.current = next
    setLists(next)
    if (storageKey) localStorage.setItem(storageKey, JSON.stringify(next))
  }, [storageKey])

  useEffect(() => {
    if (!storageKey) return
    try {
      const saved = localStorage.getItem(storageKey)
      if (saved) {
        const parsed = JSON.parse(saved)
        listsRef.current = parsed
        setLists(parsed)
      }
    } catch { /* ignore */ }

    if (!canSync) {
      setLoading(false)
      return
    }
    supabase
      .from('user_lists')
      .select('*')
      .eq('user_id', user.uid)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        setLoading(false)
        if (error) {
          // Table missing or not yet exposed: keep working locally.
          remoteOk.current = false
          console.warn('Lists stay local:', error.message)
          return
        }
        const remote = (data || []).map(fromDb)
        // Anything made locally while the table was unavailable gets pushed up.
        const remoteIds = new Set(remote.map((l) => l.id))
        const localOnly = listsRef.current.filter((l) => isRealUuid(l.id) && !remoteIds.has(l.id))
        localOnly.forEach((l) => {
          supabase.from('user_lists').insert(toDb(l, user.uid)).then(({ error: e }) => {
            if (e) console.error('List upload failed:', e.message)
          })
        })
        commit([...localOnly, ...remote])
      })
  }, [storageKey, canSync, user?.uid, commit])

  const push = (list, op) => {
    if (!canSync || !remoteOk.current || !isRealUuid(list.id)) return
    const q = supabase.from('user_lists')
    const req =
      op === 'insert' ? q.insert(toDb(list, user.uid))
      : op === 'delete' ? q.delete().eq('id', list.id).eq('user_id', user.uid)
      : q.update(toDb(list, user.uid)).eq('id', list.id).eq('user_id', user.uid)
    req.then(({ error }) => { if (error) console.error(`List ${op} failed:`, error.message) })
  }

  const createList = ({ name, description = '' }) => {
    const list = {
      id: crypto.randomUUID(),
      name: name.trim().slice(0, 80),
      description: description.trim().slice(0, 500),
      items: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    commit([list, ...listsRef.current])
    push(list, 'insert')
    return list
  }

  const updateList = (id, updates) => {
    let changed = null
    const next = listsRef.current.map((l) => {
      if (l.id !== id) return l
      changed = { ...l, ...updates, updatedAt: new Date().toISOString() }
      return changed
    })
    commit(next)
    if (changed) push(changed, 'update')
  }

  const deleteList = (id) => {
    const target = listsRef.current.find((l) => l.id === id)
    commit(listsRef.current.filter((l) => l.id !== id))
    if (target) push(target, 'delete')
  }

  const addToList = (id, item) => {
    const list = listsRef.current.find((l) => l.id === id)
    if (!list) return false
    if (list.items.some((it) => listItemKey(it) === listItemKey(item))) return false
    updateList(id, { items: [...list.items, snapshot(item)] })
    return true
  }

  const removeFromList = (id, key) => {
    const list = listsRef.current.find((l) => l.id === id)
    if (!list) return
    updateList(id, { items: list.items.filter((it) => it.key !== key) })
  }

  const moveInList = (id, key, delta) => {
    const list = listsRef.current.find((l) => l.id === id)
    if (!list) return
    const idx = list.items.findIndex((it) => it.key === key)
    const to = idx + delta
    if (idx < 0 || to < 0 || to >= list.items.length) return
    const items = [...list.items]
    const [moved] = items.splice(idx, 1)
    items.splice(to, 0, moved)
    updateList(id, { items })
  }

  return { lists, loading, createList, updateList, deleteList, addToList, removeFromList, moveInList }
}
