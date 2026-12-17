/**
 * shareCard — turn a month's insights into a shareable story-format image.
 *
 * Builds a self-contained SVG, rasterizes it to PNG, and hands the blob back
 * to the UI so the user can preview it, download it, or send it to the native
 * share sheet. Cover art is fetched and inlined as data URIs (so the canvas
 * export is never tainted); hosts that block CORS (e.g. Google Books) are
 * retried through the images.weserv.nl proxy, and anything that still fails
 * falls back to a colored placeholder tile.
 */

import { starString } from './ratingUtils'
import { sanitizeVibeTags, getVibeTag } from '../data/vibeTags'

const W = 1080
const H = 1350

const SITE_URL = 'colorcommentary.app'

const INK = '#1b1a16'
const PORCELAIN = '#f0efea'
const CARD = '#fbfaf7'
const PINK = '#d95f8f'
const SEC = '#54524a'
const MUTED = '#8f8d81'

const TYPE_COLORS = {
  music: '#a88ff0',
  movie: '#f2799f',
  tv: '#7fadea',
  book: '#8fae4e',
}
const TYPE_LABELS = { music: 'Music', movie: 'Film', tv: 'TV', book: 'Book' }

const DISPLAY_FONT = "'Bricolage Grotesque', Helvetica, Arial, sans-serif"
const BODY_FONT = 'Helvetica, Arial, sans-serif'

// Load the vendored Bricolage woff2 (same origin, so no CORS drama) once and
// cache the data URI — SVGs rendered via <img> can't reach external fonts,
// but an inlined @font-face works.
let fontPromise = null
function getDisplayFontDataUrl() {
  if (!fontPromise) {
    fontPromise = (async () => {
      try {
        const res = await fetch('/fonts/bricolage-grotesque-latin.woff2')
        if (!res.ok) return null
        const bytes = new Uint8Array(await res.arrayBuffer())
        let bin = ''
        for (let i = 0; i < bytes.length; i += 0x8000) {
          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
        }
        return 'data:font/woff2;base64,' + btoa(bin)
      } catch {
        return null // Helvetica fallback — card still renders
      }
    })()
  }
  return fontPromise
}

function escapeXml(s = '') {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function truncate(s = '', n) {
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s
}

async function blobToDataUrl(blob) {
  return await new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(blob)
  })
}

async function fetchBlob(url, timeoutMs) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: ctrl.signal, mode: 'cors', referrerPolicy: 'no-referrer' })
    if (!res.ok) return null
    return await res.blob()
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Fetch an image and inline it as a data URI. Tries the source directly,
 * then falls back to the weserv image proxy for hosts that don't send CORS
 * headers (Google Books covers, most notably). Null if both fail.
 */
async function fetchAsDataUrl(url, timeoutMs = 4500) {
  if (!url) return null
  try {
    const blob = await fetchBlob(url, timeoutMs)
    if (blob) return await blobToDataUrl(blob)
  } catch {
    /* fall through to proxy */
  }
  try {
    const proxied = `https://images.weserv.nl/?url=${encodeURIComponent(url.replace(/^https?:\/\//, ''))}&w=200&fit=cover`
    const blob = await fetchBlob(proxied, timeoutMs)
    if (blob) return await blobToDataUrl(blob)
  } catch {
    /* placeholder tile it is */
  }
  return null
}

/** Cover <image> with rounded corners, or a colored placeholder tile. */
function coverSvg({ dataUrl, type, x, y, w, h, clipId }) {
  const color = TYPE_COLORS[type] || '#c49bff'
  if (dataUrl) {
    return `
      <clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12"/></clipPath>
      <image href="${dataUrl}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})"/>
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="none" stroke="${INK}" stroke-width="2"/>`
  }
  return `
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${color}" fill-opacity="0.25"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="none" stroke="${INK}" stroke-width="2"/>
    <text x="${x + w / 2}" y="${y + h / 2 + 12}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="34" font-weight="bold" fill="${INK}">${escapeXml((TYPE_LABELS[type] || '?')[0])}</text>`
}

/** The app logo — the wordmark's 2x2 pastel dot grid. */
function logoSvg(x, y, size) {
  const tile = (size - 6) / 2
  const rx = size * 0.22
  const sq = (tx, ty, color) => `<rect x="${tx}" y="${ty}" width="${tile}" height="${tile}" rx="${rx}" fill="${color}"/>`
  return `
    <g transform="translate(${x} ${y})">
      ${sq(0, 0, TYPE_COLORS.music)}
      ${sq(tile + 6, 0, TYPE_COLORS.movie)}
      ${sq(0, tile + 6, TYPE_COLORS.tv)}
      ${sq(tile + 6, tile + 6, TYPE_COLORS.book)}
    </g>`
}

function buildSvg(insights, coverMap, username, fontDataUrl) {
  const { count, monthLabel, usingMonth, breakdown, faves, fiveStars } = insights
  const periodText = usingMonth ? `titles finished in ${monthLabel}` : 'titles finished, all time'

  const pick = fiveStars?.[0] || null
  // Don't show the five-star pick twice — the spotlight is its home.
  const rowFaves = (pick ? faves.filter((f) => f.id !== pick.id) : faves).slice(0, 3)

  // ── Header: wordmark left, @username pill right ──
  let usernamePill = ''
  if (username) {
    const label = `@${username}`
    const pillW = Math.min(430, 34 + label.length * 15.5)
    const pillX = 990 - pillW
    usernamePill = `
      <rect x="${pillX}" y="84" width="${pillW}" height="52" rx="26" fill="${PINK}"/>
      <text x="${pillX + pillW / 2}" y="118" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="26" font-weight="700" fill="#ffffff">${escapeXml(label)}</text>`
  }

  // ── Flowing vertical layout ──
  // Big stat block
  const statBlock = `
    <text x="84" y="392" font-family="${DISPLAY_FONT}" font-size="235" font-weight="800" fill="${INK}" letter-spacing="-8">${count}</text>
    <text x="90" y="452" font-family="${DISPLAY_FONT}" font-size="42" font-weight="800" fill="${PINK}" letter-spacing="-1">${escapeXml(periodText)}</text>
    ${breakdown ? `<text x="90" y="512" font-family="${DISPLAY_FONT}" font-size="32" font-weight="700" fill="${SEC}">${escapeXml(breakdown)}</text>` : ''}`

  // Favorites rows
  const rowsStart = 590
  const rowH = 134
  const rowGap = 18
  const faveHeader = rowFaves.length > 0
    ? `<text x="90" y="${rowsStart - 22}" font-family="Helvetica, Arial, sans-serif" font-size="26" font-weight="bold" fill="${MUTED}" letter-spacing="5">FAVORITES</text>`
    : ''
  const faveRows = rowFaves.map((f, i) => {
    const y = rowsStart + i * (rowH + rowGap)
    const color = TYPE_COLORS[f.type] || '#c49bff'
    const stars = starString(f.rating)
    return `
      <g transform="translate(90 ${y})">
        <rect x="0" y="0" width="900" height="${rowH}" rx="20" fill="${CARD}" stroke="${INK}" stroke-width="2.5"/>
        <rect x="0" y="13" width="9" height="${rowH - 26}" rx="4.5" fill="${color}"/>
        ${coverSvg({ dataUrl: coverMap.get(f.id), type: f.type, x: 26, y: 12, w: 80, h: rowH - 24, clipId: `fave-cov-${i}` })}
        <text x="130" y="58" font-family="${DISPLAY_FONT}" font-size="33" font-weight="800" fill="${INK}" letter-spacing="-0.5">${escapeXml(truncate(f.title, 30))}</text>
        <text x="130" y="98" font-family="Helvetica, Arial, sans-serif" font-size="25" fill="${SEC}">${escapeXml(truncate(f.creator || TYPE_LABELS[f.type] || '', 36))}</text>
        <text x="872" y="80" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="32" fill="${PINK}" letter-spacing="2">${stars}</text>
      </g>`
  }).join('')

  // Five-star spotlight flows right after the rows
  let fiveStarBlock = ''
  if (pick) {
    const y = rowsStart + rowFaves.length * (rowH + rowGap) + 14
    const extra = fiveStars.length > 1 ? `  ·  +${fiveStars.length - 1} more` : ''
    fiveStarBlock = `
      <g transform="translate(90 ${y})">
        <rect x="0" y="0" width="900" height="150" rx="20" fill="#f0b429" fill-opacity="0.16"/>
        <rect x="0" y="0" width="900" height="150" rx="20" fill="none" stroke="${INK}" stroke-width="2.5"/>
        ${coverSvg({ dataUrl: coverMap.get(pick.id), type: pick.type, x: 24, y: 14, w: 82, h: 122, clipId: 'fivestar-cov' })}
        <text x="132" y="52" font-family="Helvetica, Arial, sans-serif" font-size="21" font-weight="bold" fill="#a16207" letter-spacing="4">RAVE${escapeXml(extra)}</text>
        <text x="132" y="98" font-family="${DISPLAY_FONT}" font-size="33" font-weight="800" fill="${INK}" letter-spacing="-0.5">${escapeXml(truncate(pick.title, 29))}</text>
        ${pick.creator ? `<text x="132" y="132" font-family="Helvetica, Arial, sans-serif" font-size="24" fill="${SEC}">${escapeXml(truncate(pick.creator, 36))}</text>` : ''}
        <text x="872" y="88" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="30" fill="#d97706" letter-spacing="2">${escapeXml(starString(pick.rating))}</text>
      </g>`
  }

  const fontFace = fontDataUrl
    ? `<style>@font-face{font-family:'Bricolage Grotesque';src:url(${fontDataUrl}) format('woff2');font-weight:200 800;font-style:normal;}</style>`
    : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    ${fontFace}
    <rect width="${W}" height="${H}" fill="${PORCELAIN}"/>
    <rect x="24" y="24" width="${W - 48}" height="${H - 48}" rx="34" fill="none" stroke="${INK}" stroke-width="3"/>

    <!-- Wordmark + owner -->
    ${logoSvg(90, 76, 66)}
    <text x="176" y="106" font-family="${DISPLAY_FONT}" font-size="36" font-weight="800" fill="${INK}" letter-spacing="-1">color</text>
    <text x="176" y="142" font-family="${DISPLAY_FONT}" font-size="36" font-weight="800" fill="${INK}" letter-spacing="-1">commentary</text>
    <rect x="176" y="150" width="212" height="6" rx="3" fill="${PINK}"/>
    ${usernamePill}

    ${statBlock}

    ${faveHeader}
    ${faveRows}

    ${fiveStarBlock}

    <!-- Footer: one centered ink pill -->
    ${(() => {
      const label = username ? `follow @${username} · ${SITE_URL}` : SITE_URL
      const pillW = Math.min(940, 56 + label.length * 12.6)
      const pillX = (W - pillW) / 2
      return `
        <rect x="${pillX}" y="1244" width="${pillW}" height="54" rx="27" fill="${INK}"/>
        <text x="${W / 2}" y="1279" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="23" font-weight="700" fill="${PORCELAIN}">${escapeXml(label)}</text>`
    })()}
  </svg>`
}

function svgToPngBlob(svgString) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = W
      canvas.height = H
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0, W, H)
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png')
    }
    img.onerror = () => reject(new Error('SVG render failed'))
    // Unicode-safe base64 encode
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgString)))
  })
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Build the insight card PNG. Fetches cover art for the favorites and the
 * five-star pick (best effort — placeholders on failure).
 * @returns {Promise<{blob: Blob, filename: string}>}
 */
export async function buildInsightCard(insights, { username = '' } = {}) {
  // Collect the covers the card needs: favorites + top five-star pick.
  const wanted = new Map()
  for (const f of insights.faves || []) wanted.set(f.id, f.coverUrl)
  const topFive = insights.fiveStars?.[0]
  if (topFive) wanted.set(topFive.id, topFive.coverUrl)

  const coverMap = new Map()
  const [fontDataUrl] = await Promise.all([
    getDisplayFontDataUrl(),
    ...[...wanted.entries()].map(async ([id, url]) => {
      coverMap.set(id, await fetchAsDataUrl(url))
    }),
  ])

  const svg = buildSvg(insights, coverMap, username, fontDataUrl)
  const blob = await svgToPngBlob(svg)
  const filename = `color-commentary-${insights.usingMonth ? insights.monthLabel.toLowerCase() : 'wrapped'}.png`
  return { blob, filename }
}

/** Whether the native share sheet can take this file. */
/** Naive word-wrap: split into at most maxLines lines of ~maxChars. */
function wrapText(s = '', maxChars, maxLines) {
  const words = String(s).split(/\s+/).filter(Boolean)
  const lines = []
  let line = ''
  for (const w of words) {
    if ((line + ' ' + w).trim().length > maxChars && line) {
      lines.push(line)
      line = w
      if (lines.length === maxLines) break
    } else {
      line = (line + ' ' + w).trim()
    }
  }
  if (lines.length < maxLines && line) lines.push(line)
  else if (lines.length === maxLines && line) lines[maxLines - 1] = truncate(lines[maxLines - 1] + '…', maxChars + 1)
  return lines
}

/** A pull-quote wants one clean sentence, not a truncated paragraph. */
function firstSentence(s = '') {
  const m = String(s).trim().match(/^[^.!?]{8,}?[.!?]+/)
  return m ? m[0].trim() : String(s).trim()
}

// ── Vibe chips ──
const VIBE_CHIP_H = 46
const VIBE_CHIP_GAP = 14
// Keeps the row inside the card's inner margins.
const VIBE_ROW_MAX_W = 880
const VIBE_LOVED_FILL = '#7fe0a0'

/** The item's vibe tags, resolved to label + group. */
function itemVibes(item) {
  return sanitizeVibeTags(item?.vibeTags).map(getVibeTag).filter(Boolean)
}

/**
 * A centered row of vibe chips.
 *
 * There's no text measurement in a raw SVG string, so widths are estimated
 * from character count using the same ratio the username pill already uses.
 * Chips that don't fit the row are dropped rather than wrapped — an
 * overflowing row would break the card's measured vertical stack, and the
 * first two tags carry the point anyway.
 */
function vibeChipsSvg(tags, centerX, y) {
  if (!tags || tags.length === 0) return ''

  const kept = []
  let total = 0
  for (const tag of tags) {
    const w = 34 + tag.label.length * 15.5
    const add = w + (kept.length ? VIBE_CHIP_GAP : 0)
    if (total + add > VIBE_ROW_MAX_W) break
    kept.push({ tag, w })
    total += add
  }
  if (kept.length === 0) return ''

  let x = centerX - total / 2
  return kept
    .map(({ tag, w }) => {
      const fill = tag.group === 'loved' ? VIBE_LOVED_FILL : MUTED
      const chip = `
      <rect x="${x}" y="${y}" width="${w}" height="${VIBE_CHIP_H}" rx="23" fill="${fill}" fill-opacity="0.3"/>
      <rect x="${x}" y="${y}" width="${w}" height="${VIBE_CHIP_H}" rx="23" fill="none" stroke="${INK}" stroke-width="2"/>
      <text x="${x + w / 2}" y="${y + 31}" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="25" font-weight="700" fill="${INK}">${escapeXml(tag.label)}</text>`
      x += w + VIBE_CHIP_GAP
      return chip
    })
    .join('')
}

function buildItemSvg(item, coverDataUrl, username, fontDataUrl) {
  const color = TYPE_COLORS[item.type] || '#c49bff'
  const stars = starString(item.rating)
  const titleLines = wrapText(item.title, 22, 2)
  const quote = item.review ? firstSentence(item.review) : ''
  const reviewLines = quote ? wrapText(quote, 42, 2) : []

  let usernamePill = ''
  if (username) {
    const label = `@${username}`
    const pillW = Math.min(430, 34 + label.length * 15.5)
    const pillX = 990 - pillW
    usernamePill = `
      <rect x="${pillX}" y="84" width="${pillW}" height="52" rx="26" fill="${PINK}"/>
      <text x="${pillX + pillW / 2}" y="118" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="26" font-weight="700" fill="#ffffff">${escapeXml(label)}</text>`
  }

  // ── Vertical layout: measure the content stack, then center it between
  // the wordmark row (~y 190) and the footer pill (y 1244) so the card
  // balances itself whatever the content length. ──
  const eyebrowH = 34
  const gapEyebrowPill = 40
  const pillH = 44
  const gapPillCover = 26
  const titleH = titleLines.length * 62
  const creatorH = item.creator ? 52 : 0
  const starsH = stars ? 66 : 0
  const vibes = itemVibes(item)
  const gapStarsVibes = vibes.length > 0 ? 12 : 0
  const vibesH = vibes.length > 0 ? VIBE_CHIP_H : 0
  const reviewBoxH = reviewLines.length > 0 ? 40 + reviewLines.length * 40 : 0
  const gapStarsReview = reviewLines.length > 0 ? 34 : 0

  const regionTop = 190
  const regionBottom = 1210
  const regionH = regionBottom - regionTop

  // Everything except the cover and the gap above the title, which are the
  // two things we're willing to compress.
  const fixedH =
    eyebrowH + gapEyebrowPill + pillH + gapPillCover +
    titleH + creatorH + starsH + gapStarsVibes + vibesH +
    gapStarsReview + reviewBoxH

  // A fully-loaded card (two title lines, creator, stars, vibes, a two-line
  // quote) overflows the region at the natural cover size and runs the review
  // box into the footer pill. Claw the overflow back from the title gap first,
  // then scale the cover — both degrade gracefully, where a collision doesn't.
  let gapCoverTitle = 84
  let coverH = 500
  const over = fixedH + coverH + gapCoverTitle - regionH
  if (over > 0) {
    const fromGap = Math.min(over, gapCoverTitle - 44)
    gapCoverTitle -= fromGap
    coverH = Math.max(330, coverH - (over - fromGap))
  }
  // Keep the cover's 380x500 aspect so art isn't stretched.
  const coverW = Math.round(coverH * (380 / 500))
  const coverX = (W - coverW) / 2

  const contentH = fixedH + coverH + gapCoverTitle
  const startY = regionTop + Math.max(0, (regionH - contentH) / 2)

  const eyebrowY = startY + 27
  const pillY = startY + eyebrowH + gapEyebrowPill
  const coverY = pillY + pillH + gapPillCover
  let y = coverY + coverH + gapCoverTitle

  const titleSvg = titleLines.map((line, i) =>
    `<text x="${W / 2}" y="${y + i * 62}" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="52" font-weight="800" fill="${INK}" letter-spacing="-1.5">${escapeXml(line)}</text>`
  ).join('')
  y += titleLines.length * 62

  const creatorSvg = item.creator
    ? `<text x="${W / 2}" y="${y}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="30" fill="${SEC}">${escapeXml(truncate(item.creator, 44))}</text>`
    : ''
  if (item.creator) y += 52

  const starsSvg = stars
    ? `<text x="${W / 2}" y="${y + 6}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="44" fill="#d97706" letter-spacing="6">${stars}</text>`
    : ''
  if (stars) y += 66

  let vibesSvg = ''
  if (vibes.length > 0) {
    y += gapStarsVibes
    vibesSvg = vibeChipsSvg(vibes, W / 2, y)
    y += VIBE_CHIP_H
  }

  let reviewSvg = ''
  if (reviewLines.length > 0) {
    y += gapStarsReview
    const n = reviewLines.length
    // Baselines centered in the box: the text's visual center sits ~9px
    // above the baseline at this size.
    const lineY = (i) => reviewBoxH / 2 + 9 + (i - (n - 1) / 2) * 40
    reviewSvg = `
      <g transform="translate(${(W - 820) / 2} ${y})">
        <rect x="0" y="0" width="820" height="${reviewBoxH}" rx="20" fill="${CARD}" stroke="${INK}" stroke-width="2.5"/>
        ${reviewLines.map((line, i) =>
          `<text x="410" y="${lineY(i)}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="27" font-style="italic" fill="${SEC}">${escapeXml(i === 0 ? '“' + line : line)}${i === n - 1 ? '”' : ''}</text>`
        ).join('')}
      </g>`
  }

  const fontFace = fontDataUrl
    ? `<style>@font-face{font-family:'Bricolage Grotesque';src:url(${fontDataUrl}) format('woff2');font-weight:200 800;font-style:normal;}</style>`
    : ''

  const typePill = `
    <rect x="${W / 2 - 70}" y="${pillY}" width="140" height="44" rx="22" fill="${color}" fill-opacity="0.28"/>
    <rect x="${W / 2 - 70}" y="${pillY}" width="140" height="44" rx="22" fill="none" stroke="${INK}" stroke-width="2"/>
    <text x="${W / 2}" y="${pillY + 30}" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="24" font-weight="700" fill="${INK}">${escapeXml(TYPE_LABELS[item.type] || item.type)}</text>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    ${fontFace}
    <rect width="${W}" height="${H}" fill="${PORCELAIN}"/>
    <rect x="24" y="24" width="${W - 48}" height="${H - 48}" rx="34" fill="none" stroke="${INK}" stroke-width="3"/>

    ${logoSvg(90, 76, 66)}
    <text x="176" y="106" font-family="${DISPLAY_FONT}" font-size="36" font-weight="800" fill="${INK}" letter-spacing="-1">color</text>
    <text x="176" y="142" font-family="${DISPLAY_FONT}" font-size="36" font-weight="800" fill="${INK}" letter-spacing="-1">commentary</text>
    <rect x="176" y="150" width="212" height="6" rx="3" fill="${PINK}"/>
    ${usernamePill}

    <text x="${W / 2}" y="${eyebrowY}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="27" font-weight="bold" fill="#a16207" letter-spacing="7">JUST FINISHED</text>
    ${typePill}

    ${coverSvg({ dataUrl: coverDataUrl, type: item.type, x: coverX, y: coverY, w: coverW, h: coverH, clipId: 'item-cover' })}

    ${titleSvg}
    ${creatorSvg}
    ${starsSvg}
    ${vibesSvg}
    ${reviewSvg}

    ${(() => {
      const label = username ? `follow @${username} · ${SITE_URL}` : SITE_URL
      const pillW = Math.min(940, 56 + label.length * 12.6)
      const pillX = (W - pillW) / 2
      return `
        <rect x="${pillX}" y="1244" width="${pillW}" height="54" rx="27" fill="${INK}"/>
        <text x="${W / 2}" y="1279" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="23" font-weight="700" fill="${PORCELAIN}">${escapeXml(label)}</text>`
    })()}
  </svg>`
}

/**
 * Build a single-title "just finished" story card (1080x1350) — cover, stars,
 * and the quick take, ready for the share sheet.
 */
export async function buildItemCard(item, { username = '' } = {}) {
  const [coverDataUrl, fontDataUrl] = await Promise.all([
    fetchAsDataUrl(item.coverUrl),
    getDisplayFontDataUrl(),
  ])
  const svg = buildItemSvg(item, coverDataUrl, username, fontDataUrl)
  const blob = await svgToPngBlob(svg)
  const slug = (item.title || 'finished').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  return { blob, filename: `color-commentary-${slug}.png` }
}

/**
 * Top-ten card: a grid of covers with rank badges, titles, and stars.
 * Works for any ranked list (all media or one type), 1 to 10 items.
 * Up to four items sit in one row; more split into two balanced rows, with
 * an odd last row centered.
 */
function buildTopTenSvg(list, coverMap, { heading, subheading, username, fontDataUrl }) {
  const n = list.length
  const gap = 28
  const gridW = 900
  // Balanced rows: 6 → 3+3, 7 → 4+3, 10 → 5+5. Fewer columns means bigger
  // covers, so a short list still fills the card.
  const rows = n <= 4 ? 1 : 2
  const cols = rows === 1 ? n : Math.ceil(n / 2)
  const coverW = Math.min(rows === 1 ? 260 : 230, Math.floor((gridW - (cols - 1) * gap) / cols))
  const coverH = Math.round(coverW * 1.5)
  const titleSize = Math.max(19, Math.min(28, Math.round(coverW / 8.5)))
  const captionH = titleSize * 2 + 52
  const rowH = coverH + captionH
  // Center the grid in the space between the heading and the footer pill.
  const areaTop = 330
  const areaBottom = 1220
  const gridTop = Math.max(areaTop, Math.round(areaTop + (areaBottom - areaTop - rows * rowH) / 2))
  const titleChars = Math.max(10, Math.floor(coverW / (titleSize * 0.52)))

  let usernamePill = ''
  if (username) {
    const label = `@${username}`
    const pillW = Math.min(430, 34 + label.length * 15.5)
    const pillX = 990 - pillW
    usernamePill = `
      <rect x="${pillX}" y="84" width="${pillW}" height="52" rx="26" fill="${PINK}"/>
      <text x="${pillX + pillW / 2}" y="118" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="26" font-weight="700" fill="#ffffff">${escapeXml(label)}</text>`
  }

  const tiles = list.map((it, i) => {
    const row = Math.floor(i / cols)
    const inRow = row === 0 ? Math.min(cols, n) : n - cols
    const col = i % cols
    const rowW = inRow * coverW + (inRow - 1) * gap
    const x = (W - rowW) / 2 + col * (coverW + gap)
    const y = gridTop + row * rowH
    const badgeR = Math.round(Math.max(22, Math.min(32, coverW / 7)))
    const stars = it.rating > 0 ? starString(it.rating) : ''
    const title = truncate(it.title + (it.type === 'tv' && it.season ? ` S${it.season}` : ''), titleChars)
    return `
      ${coverSvg({ dataUrl: coverMap.get(it.id), type: it.type, x, y, w: coverW, h: coverH, clipId: `top-cov-${i}` })}
      <circle cx="${x + 6}" cy="${y + 6}" r="${badgeR}" fill="${INK}"/>
      <text x="${x + 6}" y="${y + 6 + badgeR * 0.36}" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="${Math.round(badgeR * 1.05)}" font-weight="800" fill="${PORCELAIN}">${i + 1}</text>
      <text x="${x + coverW / 2}" y="${y + coverH + titleSize + 14}" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="${titleSize}" font-weight="800" fill="${INK}">${escapeXml(title)}</text>
      ${stars ? `<text x="${x + coverW / 2}" y="${y + coverH + titleSize * 2 + 26}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="${titleSize - 2}" fill="${PINK}" letter-spacing="1">${stars}</text>` : ''}`
  }).join('')

  const fontFace = fontDataUrl
    ? `<style>@font-face{font-family:'Bricolage Grotesque';src:url(${fontDataUrl}) format('woff2');font-weight:200 800;font-style:normal;}</style>`
    : ''

  const footer = (() => {
    const label = username ? `follow @${username} · ${SITE_URL}` : SITE_URL
    const pillW = Math.min(940, 56 + label.length * 12.6)
    const pillX = (W - pillW) / 2
    return `
      <rect x="${pillX}" y="1244" width="${pillW}" height="54" rx="27" fill="${INK}"/>
      <text x="${W / 2}" y="1279" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="23" font-weight="700" fill="${PORCELAIN}">${escapeXml(label)}</text>`
  })()

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    ${fontFace}
    <rect width="${W}" height="${H}" fill="${PORCELAIN}"/>
    <rect x="24" y="24" width="${W - 48}" height="${H - 48}" rx="34" fill="none" stroke="${INK}" stroke-width="3"/>

    ${logoSvg(90, 76, 66)}
    <text x="176" y="106" font-family="${DISPLAY_FONT}" font-size="36" font-weight="800" fill="${INK}" letter-spacing="-1">color</text>
    <text x="176" y="142" font-family="${DISPLAY_FONT}" font-size="36" font-weight="800" fill="${INK}" letter-spacing="-1">commentary</text>
    <rect x="176" y="150" width="212" height="6" rx="3" fill="${PINK}"/>
    ${usernamePill}

    <text x="${W / 2}" y="246" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="64" font-weight="800" fill="${INK}" letter-spacing="-2">${escapeXml(heading)}</text>
    ${subheading ? `<text x="${W / 2}" y="292" text-anchor="middle" font-family="${DISPLAY_FONT}" font-size="28" font-weight="700" fill="${PINK}">${escapeXml(subheading)}</text>` : ''}

    ${tiles}
    ${footer}
  </svg>`
}

/**
 * Build a top-ten share card (1080x1350) from an already-ranked list.
 * `heading` e.g. "My top 10 of 2026", `subheading` e.g. "Books".
 */
export async function buildTopTenCard(list, { heading, subheading = '', username = '', slug = 'top-ten' } = {}) {
  const top = list.slice(0, 10)
  const [covers, fontDataUrl] = await Promise.all([
    Promise.all(top.map((it) => fetchAsDataUrl(it.coverUrl))),
    getDisplayFontDataUrl(),
  ])
  const coverMap = new Map(top.map((it, i) => [it.id, covers[i]]))
  const svg = buildTopTenSvg(top, coverMap, { heading, subheading, username, fontDataUrl })
  const blob = await svgToPngBlob(svg)
  return { blob, filename: `color-commentary-${slug}.png` }
}

export function canShareFile(blob, filename) {
  const file = new File([blob], filename, { type: 'image/png' })
  return !!(navigator.canShare && navigator.canShare({ files: [file] }))
}

/**
 * Send a built card to the native share sheet.
 * @returns {Promise<'shared'|'cancelled'|'unsupported'>}
 */
export async function shareCardBlob(blob, filename, title = 'My month in media') {
  const file = new File([blob], filename, { type: 'image/png' })
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title })
      return 'shared'
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled'
    }
  }
  return 'unsupported'
}
