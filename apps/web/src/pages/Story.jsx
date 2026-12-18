// The story of a meal (#17): one collected pickup replayed on the map, from the
// moment it was posted to the moment it was eaten. Play it, or drag the scrubber.
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Pause, Play } from 'lucide-react'
import { initials } from '@foodloop/shared/geo'
import { api } from '../lib/api.js'
import { useApi } from '../lib/hooks.js'
import { storyPosition } from '../lib/story.js'
import { formatDateTime, formatTime } from '../lib/time.js'
import { providerIcon, orgIcon } from '../components/map/markers.js'
import { ErrorNote, Loading, PageHeader } from '../components/ui.jsx'

const STEP_MS = 1600
const prefersLessMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function StoryMap({ story, t }) {
  const box = useRef(null)
  const map = useRef(null)
  const dot = useRef(null)
  useEffect(() => {
    const pts = story.steps.filter((s) => s.lat != null).map((s) => [s.lat, s.lng])
    if (!box.current || !pts.length) return
    const m = L.map(box.current, { zoomControl: true, scrollWheelZoom: false, keyboard: false })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m)
    m.fitBounds(L.latLngBounds(pts).pad(0.3), { maxZoom: 15 })
    L.polyline(pts, { color: '#1f6f4a', weight: 3, dashArray: '6 8', opacity: 0.8 }).addTo(m)
    const p = story.provider
    if (p.lat != null) L.marker([p.lat, p.lng], { icon: providerIcon({ ...p, initials: initials(p.name), listings: [] }), keyboard: false, title: p.name }).addTo(m)
    const r = story.recipient
    if (r.lat != null) L.marker([r.lat, r.lng], { icon: orgIcon({ name: r.label }), keyboard: false, title: r.exact ? r.label : `${r.label} (${r.area} sector)` }).addTo(m)
    const v = story.volunteer
    if (v?.lat != null) L.circleMarker([v.lat, v.lng], { radius: 6, color: '#111', weight: 2, fillColor: '#ffd23f', fillOpacity: 1 }).bindTooltip(`A volunteer (${v.area})`).addTo(m)
    dot.current = L.circleMarker(pts[0], { radius: 10, color: '#111', weight: 3, fillColor: '#e4572e', fillOpacity: 1 }).addTo(m)
    map.current = m
    return () => { m.remove(); map.current = null; dot.current = null }
  }, [story])
  useEffect(() => {
    const at = storyPosition(story.steps, t)
    if (at && dot.current) dot.current.setLatLng([at.lat, at.lng])
  }, [story, t])
  return <div ref={box} className="h-[55vh] min-h-[320px] w-full rounded-xl border-2 border-ink" role="img" aria-label={`Map of the journey of ${story.title}`} />
}

export default function Story() {
  const { id } = useParams()
  const { data, loading, error, reload } = useApi(() => api.story(id), [id])
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const story = data?.story
  const last = story ? story.steps.length - 1 : 0

  useEffect(() => {
    if (!playing || !story) return
    if (prefersLessMotion()) {
      const timer = setInterval(() => setT((x) => (x >= last ? (setPlaying(false), x) : Math.floor(x) + 1)), STEP_MS)
      return () => clearInterval(timer)
    }
    let frame
    let prev = performance.now()
    const tick = (now) => {
      const dt = (now - prev) / STEP_MS
      prev = now
      setT((x) => {
        const n = Math.min(last, x + dt)
        if (n >= last) setPlaying(false)
        return n
      })
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, story, last])

  if (loading && !data) return <Loading />
  if (error) return <ErrorNote error={error} onRetry={reload} />
  const current = Math.min(last, Math.floor(t + 1e-9))
  const play = () => {
    if (t >= last) setT(0)
    setPlaying((p) => !p)
  }

  return (
    <div>
      <PageHeader kicker="The story of a meal"
        title={`${story.quantity} ${story.unit} of ${story.title}`}
        subtitle={<>From {story.provider.name} to {story.recipient.label === 'A neighbour' ? 'a neighbour' : story.recipient.label}, {formatDateTime(story.steps[0].at)}.</>} />
      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <div>
          <StoryMap story={story} t={t} />
          <div className="mt-3 flex items-center gap-3">
            <button type="button" onClick={play} className="nb-press inline-flex items-center gap-1.5 rounded-md bg-basil px-3 py-2 font-bold text-white">
              {playing ? <><Pause size={16} aria-hidden="true" /> Pause</> : <><Play size={16} aria-hidden="true" /> Play</>}
            </button>
            <label className="flex flex-1 items-center gap-2 text-sm">
              <span className="sr-only">Step in the story</span>
              <input type="range" min="0" max={last} step="0.01" value={t} className="w-full accent-basil"
                aria-valuetext={story.steps[current].label}
                onChange={(e) => { setPlaying(false); setT(Number(e.target.value)) }} />
            </label>
          </div>
        </div>
        <ol className="nb flex flex-col gap-1 rounded-xl bg-paper p-4" aria-label="Timeline">
          {story.steps.map((s, i) => (
            <li key={s.kind}>
              <button type="button" onClick={() => { setPlaying(false); setT(i) }}
                className={`w-full rounded-md border-l-4 px-2 py-1.5 text-left text-sm ${i === current ? 'border-tomato bg-crate font-bold' : i < current ? 'border-basil' : 'border-line text-muted'}`}
                aria-current={i === current ? 'step' : undefined}>
                <span className="tabular block text-xs text-muted">{formatTime(s.at)}</span>
                {s.label}
              </button>
            </li>
          ))}
        </ol>
      </div>
      <p className="mt-4 text-sm text-muted">
        People collecting for themselves are shown only by their sector, and volunteers start from their sector's centre. <Link to="/map" className="font-bold text-basil underline">See the live map</Link>
      </p>
    </div>
  )
}
