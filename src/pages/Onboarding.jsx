import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Music, Film, Tv, BookOpen, ArrowRight, ArrowLeft, ChevronRight, Smartphone, AtSign, Globe, Check, Loader2 } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { usePublicProfile } from '../hooks/usePublicProfile'
import { supabase, isSupabaseConfigured } from '../lib/supabase'

// The four media tiles on the welcome screen.
const CATEGORIES = [
  { key: 'music', icon: Music, color: 'var(--color-accent-music)' },
  { key: 'movies', icon: Film, color: 'var(--color-accent-movies)' },
  { key: 'tv', icon: Tv, color: 'var(--color-accent-tv)' },
  { key: 'books', icon: BookOpen, color: 'var(--color-accent-books)' },
]

// Welcome, claim a username, done. The taste-tuning rounds (genres + picks
// per medium) and the archetype they produced were removed: they didn't
// shape anything you see in the app, so they were just a toll before the
// door. Your log is what drives insights now.
const STEPS = [
  { key: 'welcome' },
  { key: 'profile' },
  { key: 'done' },
]

function slugifyName(name) {
  return (name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}


export default function Onboarding() {
  const navigate = useNavigate()
  const { user, updateProfile } = useAuth()
  const publicProfile = usePublicProfile()
  const [step, setStep] = useState(0)

  // ── Claim-your-corner step state ──
  const [usernameDraft, setUsernameDraft] = useState('')
  const [wantsPublic, setWantsPublic] = useState(false)
  const [usernameTouched, setUsernameTouched] = useState(false)
  // idle | checking | available | taken
  const [availability, setAvailability] = useState('idle')

  const isRealAccount =
    isSupabaseConfigured && user?.uid && !user.uid.startsWith('demo') && !user.uid.startsWith('user-')

  // Prefill a suggestion from the display name once, if they haven't typed.
  useEffect(() => {
    if (!usernameTouched && !usernameDraft && (user?.displayName || publicProfile.username)) {
      setUsernameDraft(publicProfile.username || slugifyName(user.displayName))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.displayName, publicProfile.username])

  // Debounced availability check (real accounts only; demo saves locally).
  useEffect(() => {
    const name = usernameDraft.trim()
    if (!name || !isRealAccount || name === publicProfile.username) {
      setAvailability('idle')
      return
    }
    setAvailability('checking')
    const t = setTimeout(() => {
      supabase
        .rpc('username_taken', { name })
        .then(({ data, error }) => {
          if (error) {
            console.warn('username check failed:', error.message)
            setAvailability('idle')
          } else {
            setAvailability(data ? 'taken' : 'available')
          }
        })
    }, 450)
    return () => clearTimeout(t)
     
  }, [usernameDraft, isRealAccount, publicProfile.username])

  const saveProfileStep = async () => {
    const clean = usernameDraft.trim()
    if (clean || wantsPublic) {
      await publicProfile.savePublicProfile({
        ...(clean ? { username: clean } : {}),
        isPublic: wantsPublic,
      })
    }
  }

  const current = STEPS[step]
  const isLast = step === STEPS.length - 1


  const next = () => {
    if (isLast) {
      updateProfile({ onboardingComplete: true })
      navigate('/')
    } else {
      setStep(step + 1)
    }
  }

  const back = () => {
    if (step > 0) setStep(step - 1)
  }

  const skip = () => {
    updateProfile({ onboardingComplete: true })
    navigate('/')
  }

  return (
    <div className="min-h-screen flex flex-col bg-bg-primary text-text-primary">
      {/* Skip button */}
      {!isLast && (
        <div className="fixed top-4 right-4 z-10">
          <button
            onClick={skip}
            className="text-sm text-text-muted hover:text-text-secondary transition-colors px-3 py-1.5 rounded-lg hover:bg-bg-hover/50"
          >
            Skip for now
          </button>
        </div>
      )}

      <div className="flex-1 flex items-center justify-center p-4 md:p-8">
        <div className="w-full max-w-2xl">

          {/* ───── WELCOME ───── */}
          {current.key === 'welcome' && (
            <div className="text-center">
              <p className="flex items-center justify-center gap-2 text-[10px] font-bold uppercase tracking-[3px] text-text-muted mb-5">
                <span className="w-5 h-[3px] rounded-full bg-accent-primary inline-block" aria-hidden="true" />
                welcome to
                <span className="w-5 h-[3px] rounded-full bg-accent-primary inline-block" aria-hidden="true" />
              </p>
              <div className="flex items-center justify-center gap-3.5 mb-8">
                <div className="grid grid-cols-2 gap-1 w-11 h-11 shrink-0" aria-hidden="true">
                  <span className="rounded-[10px_10px_10px_3px] bg-accent-music" />
                  <span className="rounded-[10px_10px_10px_3px] bg-accent-movies" />
                  <span className="rounded-[10px_10px_10px_3px] bg-accent-tv" />
                  <span className="rounded-[10px_10px_10px_3px] bg-accent-books" />
                </div>
                <span
                  className="text-[34px] font-extrabold leading-[0.95] text-left text-text-primary"
                  style={{ fontFamily: "'Bricolage Grotesque', sans-serif", letterSpacing: '-1px' }}
                >
                  color
                  <br />
                  <span className="relative inline-block">
                    commentary
                    <span className="absolute left-0 right-0 -bottom-1 h-[4px] rounded-full bg-accent-primary" aria-hidden="true" />
                  </span>
                </span>
              </div>
              <h1 className="text-3xl md:text-4xl font-extrabold text-text-primary mb-4 tracking-tight">
                Everything you watch, read, and hear. In one place.
              </h1>
              <p className="text-text-secondary text-lg mb-8 max-w-md mx-auto leading-relaxed">
                Log it, rate it, make lists, and see what your year actually looked like.
              </p>
              <div className="grid grid-cols-4 gap-3 max-w-sm mx-auto mb-10">
                {CATEGORIES.map((c, i) => {
                  const { color } = c
                  const Icon = c.icon
                  return (
                    <div
                      key={i}
                      className="ink-tile relative overflow-hidden rounded-2xl h-16 flex items-center justify-center"
                      style={{ backgroundColor: `color-mix(in srgb, ${color} 16%, var(--color-bg-secondary))` }}
                    >
                      <span className="absolute top-0 right-0 w-5 h-5 rounded-bl-xl" style={{ backgroundColor: color }} aria-hidden="true" />
                      <Icon size={26} style={{ color }} />
                    </div>
                  )
                })}
              </div>
              <button
                onClick={next}
                className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full text-lg font-bold transition-all hover:opacity-90 active:scale-[0.99]"
                style={{ backgroundColor: 'var(--color-nav-bg)', color: 'var(--color-nav-text)', boxShadow: '4px 4px 0 var(--color-accent-primary)' }}
              >
                Let's Go
                <ArrowRight size={20} />
              </button>
            </div>
          )}

          {/* ───── CLAIM YOUR CORNER ───── */}
          {current.key === 'profile' && (
            <div className="max-w-lg mx-auto">
              <div className="text-center mb-8">
                <p className="text-[10px] font-bold uppercase tracking-[3px] text-text-muted mb-4">one last thing</p>
                <h1 className="text-3xl md:text-4xl font-extrabold text-text-primary mb-2 tracking-tight">
                  Claim your corner
                </h1>
                <p className="text-text-secondary leading-relaxed">
                  A username gives you a shareable page and lets friends find you. Both are optional, and you can change them anytime in Profile.
                </p>
              </div>

              {/* Username */}
              <div className="ink-tile rounded-2xl p-4 mb-4 bg-bg-secondary">
                <label className="flex items-center gap-1.5 text-sm font-bold text-text-primary mb-2" htmlFor="onboarding-username">
                  <AtSign size={14} className="text-accent-primary" />
                  Pick a username
                </label>
                <input
                  id="onboarding-username"
                  type="text"
                  value={usernameDraft}
                  onChange={(e) => {
                    setUsernameTouched(true)
                    setUsernameDraft(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ''))
                  }}
                  placeholder="your-username"
                  autoComplete="off"
                  className="w-full px-3 py-2.5 rounded-xl bg-bg-tertiary border border-border text-text-primary text-sm focus:outline-none focus:border-accent-primary"
                />
                <p className="text-xs mt-2 min-h-[1rem]">
                  {availability === 'checking' && (
                    <span className="text-text-muted inline-flex items-center gap-1"><Loader2 size={11} className="animate-spin" /> Checking…</span>
                  )}
                  {availability === 'available' && (
                    <span className="text-accent-books inline-flex items-center gap-1"><Check size={11} /> {usernameDraft} is yours if you want it</span>
                  )}
                  {availability === 'taken' && (
                    <span className="text-accent-movies">Someone beat you to that one. Try another.</span>
                  )}
                  {availability === 'idle' && usernameDraft && (
                    <span className="text-text-muted">Your page: /u/{usernameDraft}</span>
                  )}
                </p>
              </div>

              {/* Public toggle */}
              <button
                onClick={() => setWantsPublic((v) => !v)}
                className="ink-tile rounded-2xl p-4 mb-8 w-full text-left flex items-start gap-3 transition-colors bg-bg-secondary hover:bg-bg-hover/40"
                aria-pressed={wantsPublic}
              >
                <Globe size={18} className={wantsPublic ? 'text-accent-primary mt-0.5 shrink-0' : 'text-text-muted mt-0.5 shrink-0'} />
                <span className="flex-1">
                  <span className="block text-sm font-bold text-text-primary mb-0.5">Make my profile public</span>
                  <span className="block text-xs text-text-muted leading-relaxed">
                    Friends can find you in search and see your catalog and ratings. Off means invisible: nobody can see you, even with your link. You stay in control either way.
                  </span>
                </span>
                <span
                  className={`shrink-0 mt-1 w-10 h-6 rounded-full transition-colors relative ${wantsPublic ? 'bg-accent-primary' : 'bg-bg-tertiary border border-border'}`}
                  aria-hidden="true"
                >
                  <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${wantsPublic ? 'left-[18px]' : 'left-0.5'}`} />
                </span>
              </button>

              <div className="flex items-center justify-between">
                <button
                  onClick={back}
                  className="flex items-center gap-2 text-text-secondary hover:text-text-primary transition-colors px-4 py-2 rounded-lg hover:bg-bg-hover/50"
                >
                  <ArrowLeft size={18} />
                  Back
                </button>
                <div className="flex items-center gap-3">
                  <button onClick={next} className="text-sm text-text-muted hover:text-text-secondary transition-colors">
                    Maybe later
                  </button>
                  <button
                    onClick={async () => {
                      await saveProfileStep()
                      next()
                    }}
                    disabled={availability === 'taken' || publicProfile.saving}
                    className="flex items-center gap-2 bg-accent-primary hover:bg-accent-hover text-white px-6 py-2.5 rounded-full font-bold transition-colors disabled:opacity-40"
                  >
                    {publicProfile.saving ? 'Saving…' : 'Continue'}
                    <ChevronRight size={18} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ───── DONE ───── */}
          {current.key === 'done' && (
            <div>
              <div className="text-center mb-10">
                <p className="flex items-center justify-center gap-2 text-[10px] font-bold uppercase tracking-[3px] text-text-muted mb-5">
                  <span className="w-5 h-[3px] rounded-full bg-accent-primary inline-block" aria-hidden="true" />
                  you're in
                  <span className="w-5 h-[3px] rounded-full bg-accent-primary inline-block" aria-hidden="true" />
                </p>
                <h1 className="text-3xl md:text-4xl font-extrabold text-text-primary mb-2 tracking-tight">
                  Start with one thing you <span className="text-accent-primary">loved lately.</span>
                </h1>
                <p className="text-text-secondary text-lg max-w-lg mx-auto leading-relaxed">
                  Log it, rate it, and your dashboard starts telling you about your own habits: what you finish, what you drop, and your top ten of the year.
                </p>
              </div>

              {/* What you get next — generic, no fake titles */}
              <div className="mb-8">
                <h2 className="text-lg font-semibold text-text-primary text-center mb-1">
                  What you'll get on your Radar
                </h2>
                <p className="text-sm text-text-muted text-center mb-5">
                  A weekly dispatch from the parts of culture worth your attention.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    { title: 'Hyped', body: 'Popular new releases this month that critics also love.', color: 'var(--color-accent-primary)' },
                    { title: "Critics' Darlings", body: 'Quietly raved picks from NYT Books, Pitchfork, and top critics.', color: 'var(--color-accent-books)' },
                  ].map((b) => (
                    <div
                      key={b.title}
                      className="ink-tile rounded-xl p-4 text-left"
                      style={{ backgroundColor: `color-mix(in srgb, ${b.color} 12%, var(--color-bg-secondary))` }}
                    >
                      <div className="h-1 w-10 rounded-full mb-2" style={{ backgroundColor: b.color }} />
                      <p className="text-sm font-semibold text-text-primary mb-1">{b.title}</p>
                      <p className="text-xs text-text-muted leading-relaxed">{b.body}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Keep it one tap away — add-to-home-screen nudge */}
              <div
                className="ink-tile rounded-2xl p-4 max-w-md mx-auto mb-8 flex items-start gap-3 text-left"
                style={{ backgroundColor: 'color-mix(in srgb, var(--color-accent-tv) 12%, var(--color-bg-secondary))' }}
              >
                <Smartphone size={18} className="text-accent-tv mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-text-primary mb-0.5" style={{ fontFamily: 'var(--font-heading)' }}>
                    Keep it one tap away
                  </p>
                  <p className="text-xs text-text-secondary leading-relaxed">
                    {/iPad|iPhone|iPod/.test(navigator.userAgent)
                      ? 'In Safari, tap Share, then "Add to Home Screen". Color Commentary lives on your phone like an app.'
                      : 'On your phone, open the browser menu and choose "Add to Home Screen". Color Commentary lives there like an app.'}
                  </p>
                </div>
              </div>

              <div className="text-center">
                <button
                  onClick={next}
                  className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full text-lg font-bold transition-all hover:opacity-90 active:scale-[0.99]"
                  style={{ backgroundColor: 'var(--color-nav-bg)', color: 'var(--color-nav-text)', boxShadow: '4px 4px 0 var(--color-accent-primary)' }}
                >
                  Enter Your Universe
                  <ArrowRight size={20} />
                </button>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  )
}
