/**
 * TV seasons. Each logged season is its own catalog item (same title, its own
 * `season` number), so a show can be Finished for season 1 while season 2 is
 * In Progress, and each season gets its own rating and finish date.
 */

export function seasonLabel(item) {
  if (!item || item.type !== 'tv' || !item.season) return ''
  return `Season ${item.season}`
}

/** Short tag for tight spots like cover shelves: "S2". */
export function seasonShort(item) {
  if (!item || item.type !== 'tv' || !item.season) return ''
  return `S${item.season}`
}

/** The highest season of this show already in the log, or 0. */
export function latestLoggedSeason(items, item) {
  const key = (item.title || '').trim().toLowerCase()
  return items
    .filter((i) => i.type === 'tv' && (i.title || '').trim().toLowerCase() === key)
    .reduce((max, i) => Math.max(max, Number(i.season) || 0), 0)
}
