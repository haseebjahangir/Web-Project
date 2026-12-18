// Presenter mode (#16): for the projector at the demo. The big live map, tonight's
// numbers, a feed of what is happening, the ticker and a QR code to try it.
// Keys: P plays or stops Live Night, F goes full screen, Esc leaves full screen.
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Maximize, Play, Square } from 'lucide-react'
import { api, SHOW_DEMO, USE_MOCK } from '../lib/api.js'
import { useLive, LIVE_TYPES, onReconnect } from '../lib/live.js'
import { feedLine } from '../lib/liveMessages.js'
import { formatTime } from '../lib/time.js'
import { LiveMap } from '../components/map/LazyMaps.jsx'
import ImpactCounter from '../components/ImpactCounter.jsx'
import Ticker from '../components/Ticker.jsx'
import QrCode from '../components/QrCode.jsx'
import { useToast } from '../components/Toast.jsx'

const FEED_MAX = 8

function useLiveNight() {
  const [night, setNight] = useState(null)
  useEffect(() => {
    if (!SHOW_DEMO || USE_MOCK) return
    const fetchNight = () => api.liveNight().then(setNight).catch(() => {})
    fetchNight()
    return onReconnect(fetchNight)
  }, [])
  useLive((e) => setNight({ running: e.data.index < e.data.total && !e.data.error, index: e.data.index, total: e.data.total, label: e.data.label }), ['livenight.step'])
  return [night, setNight]
}

export default function Presenter() {
  const toast = useToast()
  const [feed, setFeed] = useState([])
  const [night, setNight] = useLiveNight()
  const site = typeof window === 'undefined' ? '' : window.location.origin

  useLive((e) => {
    const line = feedLine(e)
    const story = e.type === 'handover.confirmed' && e.data?.reservationId ? `/story/${e.data.reservationId}` : null
    if (line) setFeed((f) => [{ id: e.id, at: e.at, line, story }, ...f.filter((x) => x.id !== e.id)].slice(0, FEED_MAX))
  }, LIVE_TYPES)

  // The P key and the button share one path, so a failure always shows a toast.
  const toggleNight = useCallback(async () => {
    if (!SHOW_DEMO) return
    try {
      setNight(night?.running ? await api.stopLiveNight() : await api.startLiveNight())
    } catch (err) {
      toast(err.message, 'error')
    }
  }, [night, setNight, toast])

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'p') toggleNight()
      if (k === 'f') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleNight])

  return (
    <div lang="en" dir="ltr" className="flex h-dvh flex-col bg-crate text-ink">{/* not translated yet: stays left to right in Urdu mode */}
      <header className="flex items-center justify-between gap-4 border-b-2 border-ink px-5 py-3">
        <div className="flex items-baseline gap-4">
          <Link to="/" className="font-display text-2xl font-extrabold text-basil">FoodLoop</Link>
          <h1 className="whitespace-nowrap font-display text-2xl font-extrabold">Islamabad, live</h1>
        </div>
        <div className="flex items-center gap-3 text-sm">
          {SHOW_DEMO && (
            <button type="button" onClick={toggleNight}
              className="nb-press inline-flex items-center gap-1.5 rounded-md bg-paper px-3 py-1.5 font-bold">
              {night?.running ? <><Square size={14} aria-hidden="true" /> Stop</> : <><Play size={14} aria-hidden="true" /> Play Live Night</>} <kbd className="ml-1 rounded border border-ink/40 px-1 font-mono text-xs">P</kbd>
            </button>
          )}
          <button type="button" onClick={() => document.documentElement.requestFullscreen?.()} className="nb-press inline-flex items-center gap-1.5 rounded-md bg-paper px-3 py-1.5 font-bold">
            <Maximize size={14} aria-hidden="true" /> Full screen <kbd className="ml-1 rounded border border-ink/40 px-1 font-mono text-xs">F</kbd>
          </button>
        </div>
      </header>

      <main className="grid min-h-0 flex-1 gap-4 p-4 lg:grid-cols-[1fr_22rem]">
        <LiveMap className="h-full min-h-[50vh] rounded-2xl border-2 border-ink" zoom={12} />
        <aside className="flex min-h-0 flex-col gap-4">
          <ImpactCounter />
          <section className="nb flex min-h-0 flex-1 flex-col rounded-xl bg-paper p-4" aria-label="What's happening">
            <h2 className="mb-2 font-mono text-xs font-bold uppercase tracking-[0.18em]">Happening now</h2>
            <ol className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden" aria-live="polite">
              {feed.length === 0 && <li className="text-sm text-muted">Waiting for the next thing to happen…</li>}
              {feed.map((f, i) => (
                <li key={f.id} className={`fl-page border-l-4 pl-2 text-sm ${i === 0 ? 'border-tomato font-bold' : 'border-line'}`}>
                  <span className="tabular mr-1 text-xs text-muted">{formatTime(f.at)}</span>{f.line}
                  {f.story && <> <Link to={f.story} className="font-bold text-basil underline">Its story</Link></>}
                </li>
              ))}
            </ol>
          </section>
          <section className="nb flex items-center gap-3 rounded-xl bg-paper p-3">
            <QrCode value={site} size={96} />
            <p className="text-sm"><span className="block font-bold">Try it on your phone</span><span className="break-all text-muted">{site.replace(/^https?:\/\//, '')}</span></p>
          </section>
        </aside>
      </main>
      <div className="border-t-2 border-ink"><Ticker /></div>
    </div>
  )
}
