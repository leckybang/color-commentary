/**
 * "Not your vibe": the honest side of your log. What you dropped, what has
 * been "in progress" long enough to be a lie, and what you finished and
 * regretted. Stalled picks get one-tap Finish / Drop so the callout is
 * actionable, not just a scolding.
 */

import { useMemo, useState } from 'react'
import { Flame, Check, X } from 'lucide-react'
import CoverArt from './common/CoverArt'
import { formatRating } from '../utils/ratingUtils'
import { seasonShort } from '../utils/seasons'
import { computeVibeCheck, TYPE_NOUNS, STALL_DAYS } from '../utils/yearInReview'

const TABS = [
  { key: 'stalled', label: 'Stalled' },
  { key: 'dropped', label: 'Dropped' },
  { key: 'ouch', label: 'Regrets' },
]

function weeksLabel(days) {
  const w = Math.floor(days / 7)
  if (w >= 9) return `${Math.floor(days / 30)} months`
  return `${w} weeks`
}

function Shelf({ children }) {
  return <div className="flex gap-3 overflow-x-auto no-scrollbar -mx-1 px-1 pb-1">{children}</div>
}

function Tile({ item, caption, onOpen, children }) {
  const s = seasonShort(item)
  return (
    <div className="w-24 shrink-0">
      <button onClick={() => onOpen?.(item)} className="block w-full text-left" title={item.title}>
        <CoverArt title={item.title} type={item.type} creator={item.creator} coverUrl={item.coverUrl} size="md" />
        <p className="text-xs font-medium text-text-primary truncate mt-1.5">
          {item.title}{s ? ` ${s}` : ''}
        </p>
        <p className="text-[10px] text-text-muted truncate">{caption}</p>
      </button>
      {children}
    </div>
  )
}

export default function VibeCheck({ items, onOpenItem, onFinish, onUpdate }) {
  const vibe = useMemo(() => computeVibeCheck(items), [items])
  const firstWithData = TABS.find((t) => vibe[t.key].length > 0)?.key || 'stalled'
  const [tab, setTab] = useState(null)
  // Clearing the last stalled pick shouldn't strand you on an empty tab.
  const active = tab && vibe[tab].length > 0 ? tab : firstWithData

  if (!vibe.hasData) return null

  const headline = (() => {
    if (vibe.stalled.length >= 3) return `${vibe.stalled.length} things have been "in progress" for a month or more. Be honest.`
    if (vibe.worstType) {
      const noun = TYPE_NOUNS[vibe.worstType.type]
      return `You've bailed on ${vibe.worstType.dropped} ${noun.many}. That's your quickest exit.`
    }
    if (vibe.stalled.length > 0) return `Something's been gathering dust since ${weeksLabel(vibe.stalled[0].days)} ago.`
    if (vibe.dropped.length > 0) return `You've walked away from ${vibe.dropped.length}. No shame.`
    return 'You finished these. You did not enjoy them.'
  })()

  return (
    <div className="ink-card bg-bg-secondary rounded-2xl p-5 mb-6">
      <div className="flex items-center gap-2 mb-1">
        <Flame size={18} className="text-accent-movies" />
        <h2 className="font-semibold text-text-primary">Not your vibe</h2>
      </div>
      <p className="text-sm text-text-secondary mb-3">{headline}</p>

      <div className="flex gap-1.5 mb-3">
        {TABS.map((t) => {
          const n = vibe[t.key].length
          const isActive = active === t.key
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              disabled={n === 0}
              className={`px-3 py-1.5 rounded-full text-xs border-[1.5px] transition-all disabled:opacity-35 ${
                isActive ? 'font-bold border-text-primary bg-bg-tertiary text-text-primary' : 'font-semibold border-transparent text-text-secondary hover:bg-bg-hover'
              }`}
            >
              {t.label} {n > 0 && <span className="text-text-muted">{n}</span>}
            </button>
          )
        })}
      </div>

      {active === 'stalled' && (
        <>
          <p className="text-xs text-text-muted mb-2">In progress for {STALL_DAYS / 7}+ weeks. Finish it or let it go.</p>
          <Shelf>
            {vibe.stalled.slice(0, 12).map(({ item, days }) => (
              <Tile key={item.id} item={item} caption={`${weeksLabel(days)} in`} onOpen={onOpenItem}>
                <div className="flex gap-1 mt-1">
                  <button
                    onClick={() => onFinish?.(item)}
                    className="flex-1 flex items-center justify-center gap-0.5 py-1 rounded-md text-[10px] font-bold text-white"
                    style={{ backgroundColor: 'var(--color-status-finished)' }}
                    title="Mark finished"
                  >
                    <Check size={10} /> Done
                  </button>
                  <button
                    onClick={() => onUpdate?.(item.id, { status: 'dropped' })}
                    className="flex-1 flex items-center justify-center gap-0.5 py-1 rounded-md text-[10px] font-bold text-text-secondary bg-bg-tertiary hover:bg-bg-hover"
                    title="Drop it"
                  >
                    <X size={10} /> Drop
                  </button>
                </div>
              </Tile>
            ))}
          </Shelf>
        </>
      )}

      {active === 'dropped' && (
        <>
          <p className="text-xs text-text-muted mb-2">Things you started and walked away from.</p>
          <Shelf>
            {vibe.dropped.slice(0, 12).map((item) => (
              <Tile key={item.id} item={item} caption={item.creator || 'Dropped'} onOpen={onOpenItem} />
            ))}
          </Shelf>
        </>
      )}

      {active === 'ouch' && (
        <>
          <p className="text-xs text-text-muted mb-2">You finished these and rated them 2 stars or less.</p>
          <Shelf>
            {vibe.ouch.slice(0, 12).map((item) => (
              <Tile key={item.id} item={item} caption={`★ ${formatRating(item.rating)}`} onOpen={onOpenItem} />
            ))}
          </Shelf>
        </>
      )}
    </div>
  )
}
