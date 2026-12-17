/**
 * "This year" dashboard card: how much you finished in the calendar year, by
 * medium, your top three, and a tap-through to your ranked top ten.
 */

import { useMemo, useState } from 'react'
import { CalendarDays, Star, ArrowRight } from 'lucide-react'
import CoverArt from './common/CoverArt'
import Modal from './common/Modal'
import StarRating from './common/StarRating'
import { formatRating } from '../utils/ratingUtils'
import { getMediaColor } from '../utils/filterUtils'
import { seasonShort } from '../utils/seasons'
import { computeYear, countNoun, finishedAt } from '../utils/yearInReview'

const TYPE_ORDER = [
  { type: 'tv', color: 'var(--color-accent-tv)' },
  { type: 'book', color: 'var(--color-accent-books)' },
  { type: 'movie', color: 'var(--color-accent-movies)' },
  { type: 'music', color: 'var(--color-accent-music)' },
]

function titleWithSeason(item) {
  const s = seasonShort(item)
  return s ? `${item.title} (${s})` : item.title
}

export default function YearInReview({ items, onOpenItem }) {
  const year = useMemo(() => computeYear(items), [items])
  const [showTopTen, setShowTopTen] = useState(false)

  return (
    <div className="ink-card bg-bg-secondary rounded-2xl p-5 mb-6">
      <div className="flex items-center justify-between gap-3 mb-1">
        <div className="flex items-center gap-2">
          <CalendarDays size={18} className="text-accent-primary" />
          <h2 className="font-semibold text-text-primary">{year.year} so far</h2>
        </div>
        {year.topTen.length > 0 && (
          <button
            onClick={() => setShowTopTen(true)}
            className="text-sm text-accent-primary hover:underline flex items-center gap-1"
          >
            Your top {Math.min(10, year.topTen.length)} <ArrowRight size={14} />
          </button>
        )}
      </div>
      <p className="text-xs text-text-muted mb-4">
        {year.total === 0
          ? `Nothing finished in ${year.year} yet. Your first one lands here.`
          : `${year.total} finished this year${year.avgRating ? `, averaging ${year.avgRating} stars` : ''}.`}
      </p>

      {/* Counts by medium */}
      <div className="grid grid-cols-4 gap-2 mb-4">
        {TYPE_ORDER.map(({ type, color }) => {
          const n = year.byType[type]
          return (
            <div
              key={type}
              className="relative overflow-hidden rounded-xl p-2.5 border-[1.5px] border-text-primary"
              style={{ backgroundColor: `color-mix(in srgb, ${color} 16%, var(--color-bg-secondary))` }}
            >
              <span className="absolute top-0 right-0 w-3.5 h-3.5 rounded-bl-xl" style={{ backgroundColor: color }} aria-hidden="true" />
              <p className="text-xl font-extrabold text-text-primary leading-none" style={{ fontFamily: 'var(--font-heading)' }}>
                {n}
              </p>
              <p className="text-[10px] font-semibold text-text-secondary mt-1 leading-tight">{countNoun(type, n)}</p>
            </div>
          )
        })}
      </div>

      {/* Top three */}
      {year.topThree.length > 0 ? (
        <>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted mb-2">Your {year.year} faves</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {year.topThree.map((f, idx) => (
              <button
                key={f.id}
                onClick={() => onOpenItem?.(f)}
                className="flex items-center gap-2.5 p-2 rounded-xl bg-bg-tertiary/60 text-left hover:bg-bg-hover transition-colors"
                style={{ borderLeft: `3px solid ${getMediaColor(f.type)}` }}
              >
                <span className="text-lg font-extrabold text-text-muted w-4 shrink-0" style={{ fontFamily: 'var(--font-heading)' }}>{idx + 1}</span>
                <CoverArt title={f.title} type={f.type} creator={f.creator} coverUrl={f.coverUrl} size="sm" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-text-primary truncate">{titleWithSeason(f)}</p>
                  <span className="flex items-center gap-0.5 text-[11px] font-semibold text-amber-500">
                    <Star size={10} fill="currentColor" /> {formatRating(f.rating)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </>
      ) : year.total > 0 ? (
        <p className="text-xs text-text-muted italic">Rate what you finish and your favorites show up here.</p>
      ) : null}

      <Modal isOpen={showTopTen} onClose={() => setShowTopTen(false)} title={`Your top ${Math.min(10, year.topTen.length)} of ${year.year}`} maxWidth="480px">
        <ol className="space-y-2">
          {year.topTen.map((it, idx) => (
            <li key={it.id}>
              <button
                onClick={() => {
                  setShowTopTen(false)
                  onOpenItem?.(it)
                }}
                className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-bg-hover transition-colors text-left"
              >
                <span className="text-2xl font-extrabold text-text-primary w-8 text-center shrink-0" style={{ fontFamily: 'var(--font-heading)' }}>
                  {idx + 1}
                </span>
                <CoverArt title={it.title} type={it.type} creator={it.creator} coverUrl={it.coverUrl} size="sm" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-text-primary truncate">{titleWithSeason(it)}</p>
                  <p className="text-xs text-text-muted truncate">
                    {it.creator ? `${it.creator} · ` : ''}
                    finished {finishedAt(it).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <StarRating rating={it.rating} readonly size={11} />
                  <span className="text-xs font-semibold text-amber-500">{formatRating(it.rating)}</span>
                </div>
              </button>
            </li>
          ))}
        </ol>
        {year.topTen.length < 10 && (
          <p className="text-xs text-text-muted mt-4 text-center">
            Only rated finishes make the list. Rate a few more to fill out your ten.
          </p>
        )}
      </Modal>
    </div>
  )
}
