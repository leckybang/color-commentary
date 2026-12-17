/**
 * "This year" dashboard card: how much you finished in the calendar year, by
 * medium, your top three, and a tap-through to your ranked top ten.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Star, ArrowRight, Share2, Download, Loader2, ArrowLeft } from 'lucide-react'
import CoverArt from './common/CoverArt'
import Modal from './common/Modal'
import StarRating from './common/StarRating'
import { formatRating } from '../utils/ratingUtils'
import { getMediaColor } from '../utils/filterUtils'
import { seasonShort } from '../utils/seasons'
import { computeYear, countNoun, finishedAt } from '../utils/yearInReview'
import { usePublicProfile } from '../hooks/usePublicProfile'
import { buildTopTenCard, shareCardBlob, canShareFile, downloadBlob } from '../utils/shareCard'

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
  // null = closed; 'all' or a media type = open with that filter.
  const [view, setView] = useState(null)
  const showTopTen = view !== null
  const filterType = view && view !== 'all' ? view : null
  const ranked = (filterType ? year.ranked.filter((i) => i.type === filterType) : year.ranked).slice(0, 10)
  const unrated = filterType ? year.unrated.filter((i) => i.type === filterType) : year.unrated
  const filterLabel = filterType ? countNoun(filterType, 2) : 'picks'

  // Share image for whatever the popup is showing (all, or one medium).
  const { username } = usePublicProfile()
  const [building, setBuilding] = useState(false)
  const [card, setCard] = useState(null) // { blob, filename, url }
  const cardUrlRef = useRef(null)
  useEffect(() => {
    cardUrlRef.current = card?.url || null
    return () => {
      if (cardUrlRef.current) URL.revokeObjectURL(cardUrlRef.current)
    }
  }, [card])

  const openView = (v) => {
    setCard(null)
    setView(v)
  }

  const handleBuildCard = async () => {
    if (building || ranked.length === 0) return
    setBuilding(true)
    try {
      const noun = filterType ? countNoun(filterType, 2) : ''
      const heading = `My top ${ranked.length}${noun ? ` ${noun}` : ''} of ${year.year}`
      const { blob, filename } = await buildTopTenCard(ranked, {
        heading,
        subheading: 'Ranked by my own ratings',
        username,
        slug: `top-${filterType || 'all'}-${year.year}`,
      })
      setCard({ blob, filename, url: URL.createObjectURL(blob) })
    } catch (err) {
      console.error('Top ten card failed', err)
    } finally {
      setBuilding(false)
    }
  }

  const handleSendCard = async () => {
    if (!card) return
    const result = await shareCardBlob(card.blob, card.filename, `My top ${ranked.length} of ${year.year}`)
    if (result === 'unsupported') downloadBlob(card.blob, card.filename)
  }

  return (
    <div className="ink-card bg-bg-secondary rounded-2xl p-5 mb-6">
      <div className="flex items-center justify-between gap-3 mb-1">
        <div className="flex items-center gap-2">
          <CalendarDays size={18} className="text-accent-primary" />
          <h2 className="font-semibold text-text-primary">{year.year} so far</h2>
        </div>
        {year.topTen.length > 0 && (
          <button
            onClick={() => openView('all')}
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
            <button
              key={type}
              type="button"
              onClick={() => openView(type)}
              disabled={n === 0}
              title={n > 0 ? `See your ${year.year} ${countNoun(type, 2)}` : undefined}
              className="relative overflow-hidden rounded-xl p-2.5 border-[1.5px] border-text-primary text-left transition-transform enabled:hover:-translate-y-0.5 enabled:active:scale-95 disabled:cursor-default"
              style={{ backgroundColor: `color-mix(in srgb, ${color} 16%, var(--color-bg-secondary))` }}
            >
              <span className="absolute top-0 right-0 w-3.5 h-3.5 rounded-bl-xl" style={{ backgroundColor: color }} aria-hidden="true" />
              <p className="text-xl font-extrabold text-text-primary leading-none" style={{ fontFamily: 'var(--font-heading)' }}>
                {n}
              </p>
              <p className="text-[10px] font-semibold text-text-secondary mt-1 leading-tight">{countNoun(type, n)}</p>
            </button>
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

      <Modal
        isOpen={showTopTen}
        onClose={() => openView(null)}
        title={`Your ${year.year} ${filterType ? countNoun(filterType, 2) : 'top ten'}`}
        maxWidth="480px"
      >
        {card ? (
          <div>
            <img src={card.url} alt="Preview of your top ten share image" className="w-full rounded-xl border border-border shadow-lg mb-4" />
            <div className="flex gap-2">
              <button
                onClick={() => setCard(null)}
                className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-medium text-text-secondary hover:bg-bg-hover transition-colors"
              >
                <ArrowLeft size={15} /> Back
              </button>
              <button
                onClick={() => downloadBlob(card.blob, card.filename)}
                className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-medium border border-border text-text-primary hover:bg-bg-hover transition-colors"
              >
                <Download size={15} /> Download
              </button>
              <button
                onClick={handleSendCard}
                className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-semibold bg-accent-primary text-white hover:bg-accent-hover transition-colors"
              >
                <Share2 size={15} /> {canShareFile(card.blob, card.filename) ? 'Share' : 'Save image'}
              </button>
            </div>
          </div>
        ) : (
        <>
        {/* Filter chips */}
        <div className="flex flex-wrap gap-1.5 mb-4">
          {[{ type: 'all', color: 'var(--color-accent-primary)' }, ...TYPE_ORDER].map(({ type, color }) => {
            const active = view === type
            const n = type === 'all' ? year.total : year.byType[type]
            return (
              <button
                key={type}
                type="button"
                onClick={() => openView(type)}
                disabled={n === 0}
                className={`px-3 py-1.5 rounded-full text-xs border-[1.5px] transition-all disabled:opacity-35 ${active ? 'font-bold' : 'font-semibold hover:opacity-90'}`}
                style={{
                  color: type === 'all' ? 'var(--color-text-primary)' : color,
                  backgroundColor: `color-mix(in srgb, ${color} ${active ? 22 : 8}%, var(--color-bg-secondary))`,
                  borderColor: active ? `color-mix(in srgb, ${color} 55%, transparent)` : 'transparent',
                }}
              >
                {type === 'all' ? 'All' : countNoun(type, 2).replace(/^./, (c) => c.toUpperCase())}
                <span className="ml-1 opacity-60">{n}</span>
              </button>
            )
          })}
        </div>

        {ranked.length > 0 ? (
          <ol className="space-y-2">
            {ranked.map((it, idx) => (
              <li key={it.id}>
                <button
                  onClick={() => {
                    setView(null)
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
        ) : (
          <p className="text-sm text-text-muted text-center py-4">No rated {filterLabel} yet this year.</p>
        )}

        {/* Everything else you finished in this view, so the count adds up. */}
        {unrated.length > 0 && (
          <div className="mt-5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted mb-2">
              Also finished, not rated ({unrated.length})
            </p>
            <div className="flex gap-3 overflow-x-auto no-scrollbar -mx-1 px-1 pb-1">
              {unrated.map((it) => (
                <button
                  key={it.id}
                  onClick={() => {
                    setView(null)
                    onOpenItem?.(it)
                  }}
                  className="w-20 shrink-0 text-left"
                  title={it.title}
                >
                  <CoverArt title={it.title} type={it.type} creator={it.creator} coverUrl={it.coverUrl} size="md" />
                  <p className="text-[10px] font-medium text-text-primary truncate mt-1">{titleWithSeason(it)}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {ranked.length > 0 && (
          <button
            onClick={handleBuildCard}
            disabled={building}
            className="w-full mt-5 flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-bold transition-all active:scale-[0.99] disabled:opacity-60"
            style={{ backgroundColor: 'var(--color-nav-bg)', color: 'var(--color-nav-text)', boxShadow: '3px 3px 0 var(--color-accent-primary)' }}
          >
            {building ? <><Loader2 size={14} className="animate-spin" /> Making your image…</> : <><Share2 size={14} /> Share as image</>}
          </button>
        )}
        </>
        )}
      </Modal>
    </div>
  )
}
