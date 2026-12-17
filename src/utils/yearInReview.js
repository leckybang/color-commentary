/**
 * Year-in-review and "not your vibe" stats, computed from the same item shape
 * useCatalog returns. Nothing here is stored: it is all derived on the fly.
 */

const DAY = 86400000

/** When something counts as finished: its completion date, else when added. */
export function finishedAt(item) {
  return new Date(item.dateConsumed || item.dateAdded || 0)
}

/** When something went In Progress. Older items never recorded it, so they fall back to when they were added. */
export function startedAt(item) {
  return new Date(item.dateStarted || item.dateAdded || 0)
}

export const TYPE_NOUNS = {
  tv: { one: 'show', many: 'shows' },
  book: { one: 'book', many: 'books' },
  movie: { one: 'film', many: 'films' },
  music: { one: 'album', many: 'albums' },
}

export function countNoun(type, n) {
  const noun = TYPE_NOUNS[type]
  return noun ? (n === 1 ? noun.one : noun.many) : 'titles'
}

/**
 * Finished this calendar year, ranked. Rated things lead (highest first, then
 * most recent); unrated finishes trail so a top ten can still fill up early
 * in the year without pretending they were favorites.
 */
export function computeYear(items = [], now = new Date()) {
  const year = now.getFullYear()
  const start = new Date(year, 0, 1)
  const finished = items.filter((i) => i.status === 'finished' && finishedAt(i) >= start)

  const byType = { tv: 0, book: 0, movie: 0, music: 0 }
  finished.forEach((i) => { if (byType[i.type] !== undefined) byType[i.type]++ })

  const ranked = [...finished]
    .filter((i) => i.rating > 0)
    .sort((a, b) => (b.rating - a.rating) || (finishedAt(b) - finishedAt(a)))

  const rated = ranked.length
  const avg = rated ? ranked.reduce((s, i) => s + i.rating, 0) / rated : 0

  // Finished but never rated, newest first: shown under the ranked list so
  // the per-medium view accounts for everything you finished.
  const unrated = finished
    .filter((i) => !(i.rating > 0))
    .sort((a, b) => finishedAt(b) - finishedAt(a))

  return {
    year,
    total: finished.length,
    ranked,
    unrated,
    byType,
    topThree: ranked.slice(0, 3),
    topTen: ranked.slice(0, 10),
    rated,
    avgRating: avg ? Math.round(avg * 10) / 10 : 0,
  }
}

/**
 * The spicy section. Three kinds of "not for me":
 *  - dropped: you bailed (status Dropped), most recent first
 *  - stalled: In Progress for 4+ weeks
 *  - ouch: finished but rated 2 or under
 * plus the medium you abandon most, when there's enough signal to say so.
 */
export const STALL_DAYS = 28

export function computeVibeCheck(items = [], now = new Date()) {
  const nowMs = now.getTime()

  const dropped = items
    .filter((i) => i.status === 'dropped')
    .sort((a, b) => new Date(b.dateAdded || 0) - new Date(a.dateAdded || 0))

  const stalled = items
    .filter((i) => i.status === 'watching')
    .map((i) => ({ item: i, days: Math.floor((nowMs - startedAt(i).getTime()) / DAY) }))
    .filter((x) => x.days >= STALL_DAYS)
    .sort((a, b) => b.days - a.days)

  const ouch = items
    .filter((i) => i.status === 'finished' && i.rating > 0 && i.rating <= 2)
    .sort((a, b) => (a.rating - b.rating) || (finishedAt(b) - finishedAt(a)))

  // Drop rate per medium: dropped / (dropped + finished). Needs at least two
  // drops before we call it a pattern.
  let worstType = null
  for (const type of Object.keys(TYPE_NOUNS)) {
    const d = items.filter((i) => i.type === type && i.status === 'dropped').length
    const f = items.filter((i) => i.type === type && i.status === 'finished').length
    if (d < 2) continue
    const rate = d / (d + f)
    if (!worstType || rate > worstType.rate) worstType = { type, dropped: d, rate }
  }

  return {
    dropped,
    stalled,
    ouch,
    worstType,
    hasData: dropped.length + stalled.length + ouch.length > 0,
  }
}
