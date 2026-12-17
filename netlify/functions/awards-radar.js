/**
 * Recent Accolades — award nominees and winners, from Wikidata.
 *
 * There is no free API for "what just got nominated for an Oscar." Wikidata
 * is the closest thing: it models `nominated for` (P1411) as structured data
 * anyone can query with SPARQL, and it's community-maintained rather than
 * scraped, so nothing here is invented.
 *
 * Coverage caveat, in plain terms: Wikidata's nomination data is good for
 * film (Best Picture) and literary prizes (Booker, Hugo) and thin-to-absent
 * for the Emmys, Grammys, and Pulitzers, whose ceremonies are modelled
 * differently. The radar treats a small result set as normal and hides the
 * shelf rather than padding it.
 *
 * Runs server-side because Wikidata wants a descriptive User-Agent and the
 * query is slow enough (a few seconds cold, sub-second warm) to be worth
 * caching away from the browser.
 */

import { corsHeaders, handleOptions } from './_shared/cors.js'

const SPARQL_URL = 'https://query.wikidata.org/sparql'
// Wikidata's access policy asks for a contactable User-Agent. Anonymous or
// generic agents get throttled first.
const USER_AGENT = 'ColorCommentary/1.0 (https://colorcommentary.app)'

// Each award maps to exactly one medium, which is why the query doesn't need
// to ask Wikidata for the work's type — a Booker nominee is a book. Awards
// that currently return nothing are kept: they cost nothing extra in the
// query, and they light up for free if Wikidata's coverage improves.
const AWARDS = {
  Q102427: { type: 'movie', label: 'Academy Award, Best Picture', short: 'Oscar nominee' },
  Q989438: { type: 'tv', label: 'Emmy, Outstanding Drama Series', short: 'Emmy nominee' },
  Q2110156: { type: 'tv', label: 'Emmy, Outstanding Comedy Series', short: 'Emmy nominee' },
  Q904528: { type: 'music', label: 'Grammy, Album of the Year', short: 'Grammy nominee' },
  Q843219: { type: 'music', label: 'Grammy, Record of the Year', short: 'Grammy nominee' },
  Q160082: { type: 'book', label: 'Booker Prize', short: 'Booker nominee' },
  Q833633: { type: 'book', label: 'Pulitzer Prize for Fiction', short: 'Pulitzer nominee' },
  Q3873144: { type: 'book', label: 'National Book Award for Fiction', short: 'NBA nominee' },
  Q18884: { type: 'book', label: "Women's Prize for Fiction", short: "Women's Prize nominee" },
  Q255032: { type: 'book', label: 'Hugo Award for Best Novel', short: 'Hugo nominee' },
}

/**
 * Hand-curated slate of the latest major ceremonies. Wikidata reliably covers
 * only Best Picture and a few literary prizes, so on its own the shelf showed
 * three stale nominees. Each entry here was checked against the ceremony's
 * own announcement or major coverage at the time it was added.
 *
 * Refresh after each ceremony: replace that award's block, set `awardedAt` to
 * the ceremony date, and drop anything older than ~12 months. Entries past
 * CURATED_MAX_AGE_DAYS fall off automatically so a forgotten update degrades
 * to a shorter shelf, never a stale one.
 *
 * Last updated December 2026.
 */
const CURATED = [
  // Booker Prize, 9 Nov 2026
  { title: 'The End of Everything', creator: 'M. John Harrison', type: 'book', award: 'Booker Prize 2026 winner', awardShort: 'Booker winner', awardedAt: '2026-11-09', winner: true },
  { title: 'The Disappearers', creator: 'Marlon James', type: 'book', award: 'Booker Prize 2026 shortlist', awardShort: 'Booker shortlist', awardedAt: '2026-09-22' },
  { title: 'John of John', creator: 'Douglas Stuart', type: 'book', award: 'Booker Prize 2026 shortlist', awardShort: 'Booker shortlist', awardedAt: '2026-09-22' },
  { title: 'Black Bag', creator: 'Luke Kennard', type: 'book', award: 'Booker Prize 2026 shortlist', awardShort: 'Booker shortlist', awardedAt: '2026-09-22' },
  { title: 'May We Feed the King', creator: 'Rebecca Perry', type: 'book', award: 'Booker Prize 2026 shortlist', awardShort: 'Booker shortlist', awardedAt: '2026-09-22' },
  // National Book Awards, 18 Nov 2026
  { title: 'Paradiso 17', creator: 'Hannah Lillith Assadi', type: 'book', award: 'National Book Award for Fiction 2026', awardShort: 'National Book Award winner', awardedAt: '2026-11-18', winner: true },
  // Women's Prize, June 2026
  { title: 'The Correspondent', creator: 'Virginia Evans', type: 'book', award: "Women's Prize for Fiction 2026", awardShort: "Women's Prize winner", awardedAt: '2026-06-11', winner: true },
  // International Booker, 19 May 2026
  { title: 'Taiwan Travelogue', creator: 'Yáng Shuāng-zǐ', type: 'book', award: 'International Booker Prize 2026', awardShort: 'International Booker', awardedAt: '2026-05-19', winner: true },
  // Pulitzer, May 2026
  { title: 'Angel Down', creator: 'Daniel Kraus', type: 'book', award: 'Pulitzer Prize for Fiction 2026', awardShort: 'Pulitzer winner', awardedAt: '2026-05-04', winner: true },

  // Emmys, 14 Sep 2026
  { title: 'The Pitt', creator: '', type: 'tv', award: 'Emmy, Outstanding Drama Series 2026', awardShort: 'Emmy winner', awardedAt: '2026-09-14', winner: true },
  { title: "Widow's Bay", creator: '', type: 'tv', award: 'Emmy, Outstanding Comedy Series 2026', awardShort: 'Emmy winner', awardedAt: '2026-09-14', winner: true },
  { title: 'DTF St. Louis', creator: '', type: 'tv', award: 'Emmy, Outstanding Limited Series 2026', awardShort: 'Emmy winner', awardedAt: '2026-09-14', winner: true },
  { title: 'Pluribus', creator: '', type: 'tv', award: 'Emmy 2026, Lead Actress in a Drama (Rhea Seehorn)', awardShort: 'Emmy winner', awardedAt: '2026-09-14', winner: true },
  { title: 'The Beast in Me', creator: '', type: 'tv', award: 'Emmy 2026, Lead Actor in a Limited Series (Matthew Rhys)', awardShort: 'Emmy winner', awardedAt: '2026-09-14', winner: true },
  { title: 'Hacks', creator: '', type: 'tv', award: 'Emmy 2026, Lead Actress in a Comedy (Jean Smart)', awardShort: 'Emmy winner', awardedAt: '2026-09-14', winner: true },

  // Oscars, 15 Mar 2026
  { title: 'One Battle After Another', creator: 'Paul Thomas Anderson', type: 'movie', award: 'Academy Award, Best Picture 2026', awardShort: 'Best Picture winner', awardedAt: '2026-03-15', winner: true },
  { title: 'Sinners', creator: 'Ryan Coogler', type: 'movie', award: 'Academy Award 2026, Best Actor (Michael B. Jordan)', awardShort: 'Oscar winner', awardedAt: '2026-03-15', winner: true },
  { title: 'Hamnet', creator: 'Chloé Zhao', type: 'movie', award: 'Academy Award 2026, Best Picture nominee', awardShort: 'Best Picture nominee', awardedAt: '2026-03-15' },
  { title: 'Sentimental Value', creator: 'Joachim Trier', type: 'movie', award: 'Academy Award 2026, Best Picture nominee', awardShort: 'Best Picture nominee', awardedAt: '2026-03-15' },
  { title: 'Marty Supreme', creator: 'Josh Safdie', type: 'movie', award: 'Academy Award 2026, Best Picture nominee', awardShort: 'Best Picture nominee', awardedAt: '2026-03-15' },
  { title: 'The Secret Agent', creator: 'Kleber Mendonça Filho', type: 'movie', award: 'Academy Award 2026, Best Picture nominee', awardShort: 'Best Picture nominee', awardedAt: '2026-03-15' },
  { title: 'Train Dreams', creator: 'Clint Bentley', type: 'movie', award: 'Academy Award 2026, Best Picture nominee', awardShort: 'Best Picture nominee', awardedAt: '2026-03-15' },

  // Grammys, 1 Feb 2026
  { title: 'DeBÍ TiRAR MáS FOToS', creator: 'Bad Bunny', type: 'music', award: 'Grammy, Album of the Year 2026', awardShort: 'Album of the Year', awardedAt: '2026-02-01', winner: true },
  { title: "Man's Best Friend", creator: 'Sabrina Carpenter', type: 'music', award: 'Grammy 2026, Album of the Year nominee', awardShort: 'Grammy nominee', awardedAt: '2026-02-01' },
  { title: 'MAYHEM', creator: 'Lady Gaga', type: 'music', award: 'Grammy 2026, Album of the Year nominee', awardShort: 'Grammy nominee', awardedAt: '2026-02-01' },
  { title: 'Let God Sort Em Out', creator: 'Clipse', type: 'music', award: 'Grammy 2026, Album of the Year nominee', awardShort: 'Grammy nominee', awardedAt: '2026-02-01' },
  { title: 'MUTT', creator: 'Leon Thomas', type: 'music', award: 'Grammy 2026, Album of the Year nominee', awardShort: 'Grammy nominee', awardedAt: '2026-02-01' },
]

const CURATED_MAX_AGE_DAYS = 400

function freshCurated(now = Date.now()) {
  return CURATED.filter((c) => now - new Date(c.awardedAt).getTime() < CURATED_MAX_AGE_DAYS * 86400000)
}

/**
 * Curated first (it carries winner/shortlist status Wikidata can't), then
 * any Wikidata nominee the curated slate doesn't already cover. Winners lead,
 * then newest ceremony first.
 */
function mergeAccolades(curated, wikidata) {
  const key = (it) => `${it.type}:${String(it.title).trim().toLowerCase()}`
  const seen = new Set(curated.map(key))
  const extra = wikidata.filter((w) => !seen.has(key(w)))
  return [...curated, ...extra].sort((a, b) => {
    if (!!b.winner !== !!a.winner) return b.winner ? 1 : -1
    return String(b.awardedAt || b.releaseDate || '').localeCompare(String(a.awardedAt || a.releaseDate || ''))
  })
}

const MAX_ITEMS = 40
// Award seasons move on the order of months, so the function holds its own
// answer for a day. The HTTP header is deliberately shorter (an hour): the
// in-memory cache already absorbs the SPARQL cost, and a day-long browser
// cache means a correction to this shelf takes a day to reach anyone who
// already loaded it.
const CACHE_TTL_MS = 24 * 60 * 60 * 1000
// Browsers must not hold this: a browser copy outlives a deploy, which is how
// an updated slate kept showing the old three titles. Netlify's edge may keep
// it for an hour (s-maxage); a new deploy clears the edge.
const CACHE_HEADER = 'public, max-age=0, s-maxage=3600'
let cache = { at: 0, items: null }

/**
 * Works nominated for one of the tracked awards whose FIRST publication is
 * recent.
 *
 * The `FILTER NOT EXISTS` clause is what keeps re-releases out: a 2022 film
 * with a 2025 anniversary screening has an old P577 too, so it fails the
 * check and drops out. Without it, Avatar shows up as a new Oscar contender.
 */
function buildQuery(sinceIso) {
  const values = Object.keys(AWARDS).map((q) => `wd:${q}`).join(' ')
  return `SELECT DISTINCT ?work ?workLabel ?award ?pub ?makerLabel WHERE {
  VALUES ?award { ${values} }
  ?work wdt:P1411 ?award ; wdt:P577 ?pub .
  FILTER(?pub > "${sinceIso}"^^xsd:dateTime)
  FILTER NOT EXISTS { ?work wdt:P577 ?older . FILTER(?older < "${sinceIso}"^^xsd:dateTime) }
  OPTIONAL { ?work wdt:P57 ?maker }
  OPTIONAL { ?work wdt:P50 ?maker }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
LIMIT 200`
}

function awardIdFromUri(uri = '') {
  const m = String(uri).match(/Q\d+$/)
  return m ? m[0] : ''
}

/**
 * Wikidata returns one row per (work, award, maker, publication date) combo,
 * so a film with two directors and three release dates arrives six times.
 * Collapse to one entry per work, keeping the earliest publication date and
 * joining co-creators.
 */
function collapse(bindings) {
  const byWork = new Map()

  for (const row of bindings) {
    const workUri = row.work?.value || ''
    const title = row.workLabel?.value || ''
    const awardId = awardIdFromUri(row.award?.value)
    const meta = AWARDS[awardId]
    if (!workUri || !title || !meta) continue
    // An unlabelled item comes back as its own Q-id. That's a data gap, not a
    // title.
    if (/^Q\d+$/.test(title)) continue

    const pub = row.pub?.value || ''
    const maker = row.makerLabel?.value || ''

    const existing = byWork.get(workUri)
    if (!existing) {
      byWork.set(workUri, {
        title,
        creator: maker,
        type: meta.type,
        award: meta.label,
        awardShort: meta.short,
        releaseDate: pub,
        makers: maker ? new Set([maker]) : new Set(),
      })
      continue
    }
    if (maker) existing.makers.add(maker)
    if (pub && (!existing.releaseDate || pub < existing.releaseDate)) existing.releaseDate = pub
  }

  return [...byWork.values()].map((w) => ({
    title: w.title,
    creator: [...w.makers].slice(0, 2).join(', '),
    type: w.type,
    award: w.award,
    awardShort: w.awardShort,
    releaseDate: w.releaseDate,
    year: (w.releaseDate || '').slice(0, 4),
  }))
}

export async function handler(event) {
  const origin = event.headers?.origin || ''
  if (event.httpMethod === 'OPTIONS') return handleOptions(origin)

  if (cache.items && Date.now() - cache.at < CACHE_TTL_MS) {
    return {
      statusCode: 200,
      headers: { ...corsHeaders(origin), 'Cache-Control': CACHE_HEADER },
      body: JSON.stringify({ items: cache.items, cached: true }),
    }
  }

  // Eighteen months back. Award seasons run roughly six months behind release
  // (an autumn film is nominated the following spring), so this covers the
  // current cycle and the one before it. Two years pulled in the cycle before
  // THAT, which is how a shelf labelled "Recent" ended up showing 2024 films.
  // Fewer, current picks beat a full shelf of stale ones — and the set grows
  // on its own as each new season is entered into Wikidata.
  const since = new Date()
  since.setMonth(since.getMonth() - 18)
  const sinceIso = `${since.toISOString().slice(0, 10)}T00:00:00Z`

  const curated = freshCurated()
  const respond = (items, extra = {}) => ({
    statusCode: 200,
    headers: { ...corsHeaders(origin), 'Cache-Control': CACHE_HEADER },
    body: JSON.stringify({ items, ...extra }),
  })

  let wikidata = []
  try {
    const res = await fetch(`${SPARQL_URL}?query=${encodeURIComponent(buildQuery(sinceIso))}`, {
      headers: { Accept: 'application/sparql-results+json', 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(8000),
    })
    if (res.ok) {
      const data = await res.json()
      wikidata = collapse(data.results?.bindings || [])
    } else {
      console.warn('Wikidata SPARQL failed', res.status)
    }
  } catch (err) {
    console.warn('awards-radar Wikidata fetch failed', err.message)
  }

  const items = mergeAccolades(curated, wikidata).slice(0, MAX_ITEMS)
  // Only cache once Wikidata answered: a throttled query shouldn't pin the
  // curated-only list for a whole day.
  if (wikidata.length > 0) cache = { at: Date.now(), items }
  return respond(items)
}
