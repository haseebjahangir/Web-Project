// The live map of Islamabad: restaurants light up when they post food,
// organizations pulse when they queue, volunteer dots travel to deliver.
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import L from 'leaflet'
import { heatCircles } from '../../lib/heat.js'
import 'leaflet/dist/leaflet.css'
import { arcPoints, ISLAMABAD_BOUNDS } from '@foodloop/shared/geo'
import { api, USE_MOCK } from '../../lib/api.js'
import { onReconnect, useLive, useLiveStatus } from '../../lib/live.js'
import { serverNow } from '../../lib/time.js'
import { isMapBusy, mapReducer, pruneMapState, reloadMapState, volunteerPosition } from './mapState.js'
import { orgIcon, orgPopup, providerIcon, providerPopup, volunteerIcon } from './markers.js'
import { addSectorGrid } from './SectorGrid.js'
import DecisionCard from './DecisionCard.jsx'
import LiveNightBanner from './LiveNightBanner.jsx'

const CENTER = [33.69, 73.04]
const bounds = L.latLngBounds([ISLAMABAD_BOUNDS.south, ISLAMABAD_BOUNDS.west], [ISLAMABAD_BOUNDS.north, ISLAMABAD_BOUNDS.east])

function reducer(state, action) {
  if (action.kind === 'init') return reloadMapState(state, action.snapshot, action.now ?? serverNow())
  if (action.kind === 'tick') return pruneMapState(state, serverNow())
  if (!state) return state
  return mapReducer(state, action.event, action.now)
}

// Pins are buttons for screen readers and keyboards too: give each a name.
const providerTitle = (p) => `${p.name}: ${p.listings?.length ? `${p.listings.length} ${p.listings.length === 1 ? 'listing' : 'listings'} open` : 'nothing open right now'}`

export default function LiveMap({ className = '', scrollWheelZoom = true, showLegend = true, zoom = 12, bannerClassName, heat = null }) {
  const box = useRef(null)
  const map = useRef(null)
  const layers = useRef({ providers: new Map(), orgs: new Map(), tasks: new Map() })
  const [state, dispatch] = useReducer(reducer, null)
  const [error, setError] = useState(null)
  const [tilesDown, setTilesDown] = useState(false)
  const [, tick] = useState(0)
  const status = useLiveStatus()

  const load = useCallback(() => {
    if (USE_MOCK) return
    api.map().then((snapshot) => {
      setError(null)
      dispatch({ kind: 'init', snapshot })
    }).catch((e) => setError(e))
  }, [])

  useLive((event) => {
    dispatch({ kind: 'event', event, now: serverNow() })
    // Live Night re-seeds the database on its first beat: start from the new data.
    if (event.type === 'livenight.step' && event.data?.reset) load()
  })
  useEffect(() => {
    load()
    return onReconnect(load)
  }, [load])

  // Create the Leaflet map once.
  useEffect(() => {
    if (!box.current || map.current) return
    const m = L.map(box.current, { center: CENTER, zoom, minZoom: 11, maxBounds: bounds.pad(0.2), scrollWheelZoom, zoomControl: true, attributionControl: true })
    const tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m)
    let errors = 0
    let loaded = false
    tiles.on('tileload', () => { loaded = true })
    tiles.on('tileerror', () => {
      errors += 1
      if (errors >= 4) setTilesDown(true)
    })
    const t = setTimeout(() => { if (!loaded) setTilesDown(true) }, 6000)
    map.current = m
    return () => {
      clearTimeout(t)
      m.remove()
      map.current = null
      layers.current = { providers: new Map(), orgs: new Map(), tasks: new Map() }
    }
  }, [scrollWheelZoom, zoom])

  // Heat layer (#18): where food was rescued, circles sized by kg, under the pins.
  useEffect(() => {
    const m = map.current
    if (!m || !heat?.sectors?.length) return
    // Rescued in green, wasted in red.
    const [stroke, fill] = heat.kind === 'wasted' ? ['#c0392b', '#e4572e'] : ['#1e4d3b', '#2f9e6e']
    const group = L.layerGroup(heatCircles(heat.sectors, heat.kind).map((c) =>
      L.circle([c.lat, c.lng], { radius: c.radius, color: stroke, weight: 1, fillColor: fill, fillOpacity: 0.28, interactive: true })
        .bindTooltip(c.label))).addTo(m)
    return () => group.remove()
  }, [heat])

  // Offline fallback: draw the sectors so the pins still make sense.
  useEffect(() => {
    if (!tilesDown || !map.current) return
    return addSectorGrid(map.current)
  }, [tilesDown])

  // Re-render while something is lit, pulsing or moving.
  // Each tick also drops what has run out, so an idle map goes quiet instead of redrawing forever.
  const busy = isMapBusy(state, serverNow())
  useEffect(() => {
    if (!busy) return
    const id = setInterval(() => { dispatch({ kind: 'tick' }); tick((n) => n + 1) }, 250)
    return () => clearInterval(id)
  }, [busy])

  // Draw the state onto the map.
  const now = serverNow()
  useEffect(() => {
    const m = map.current
    if (!m || !state) return
    const reg = layers.current
    const lit = (kind, id) => state.flashes.some((f) => f.kind === kind && f.id === id && f.until > now)

    sync(reg.providers, Object.values(state.providers), (p) => {
      const icon = providerIcon(p, { lit: lit('provider', p.id) })
      return { key: icon.options.html + providerPopup(p), create: () => L.marker([p.lat, p.lng], { icon, riseOnHover: true, title: providerTitle(p) }).bindPopup(providerPopup(p)).addTo(m), update: (mk) => { mk.options.title = providerTitle(p); mk.setIcon(icon); mk.setPopupContent(providerPopup(p)) } }
    })
    sync(reg.orgs, Object.values(state.organizations), (o) => {
      const icon = orgIcon(o, { pulse: lit('org', o.id) })
      return { key: icon.options.html + orgPopup(o), create: () => L.marker([o.lat, o.lng], { icon, title: `${o.name}: welfare organization` }).bindPopup(orgPopup(o)).addTo(m), update: (mk) => { mk.setIcon(icon); mk.setPopupContent(orgPopup(o)) } }
    })

    const tasks = Object.values(state.tasks)
    sync(reg.tasks, tasks, (t) => {
      const pos = volunteerPosition(t, now)
      if (!pos) return null
      const [from, to] = t.status === 'ACCEPTED' ? [t.start?.lat != null ? t.start : t.from, t.from] : [t.from, t.to]
      const key = `${t.status}`
      return {
        key,
        create: () => {
          const line = L.polyline(arcPoints(from, to), { className: 'fl-route', interactive: false }).addTo(m)
          const dot = L.marker([pos.lat, pos.lng], { icon: volunteerIcon(), interactive: false, keyboard: false, zIndexOffset: 500 }).addTo(m)
          return { line, dot, remove: () => { line.remove(); dot.remove() } }
        },
        update: (layer) => {
          layer.line.setLatLngs(arcPoints(from, to))
          layer.dot.setLatLng([pos.lat, pos.lng])
        },
        move: (layer) => layer.dot.setLatLng([pos.lat, pos.lng]),
      }
    })
  })

  if (USE_MOCK) {
    return <div className={`grid place-items-center rounded-2xl bg-leaf p-6 text-center text-basil ${className}`}>The live map needs the real API. Set VITE_USE_MOCK=false.</div>
  }

  return (
    <div className={`fl-map relative overflow-hidden ${tilesDown ? 'fl-map--offline' : ''} ${className}`}>
      <div ref={box} className="absolute inset-0 z-0" aria-label="Live map of food rescues in Islamabad" role="region" />
      {state?.liveNight && <LiveNightBanner step={state.liveNight} className={bannerClassName} />}
      {state?.decision && state.decision.until > now && <DecisionCard decision={state.decision} />}
      {showLegend && (
        <div className="pointer-events-none absolute bottom-2 left-2 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-paper/90 px-3 py-1.5 text-xs text-ink shadow-sm">
          <span className="flex items-center gap-1.5 font-semibold">
            <span className={`inline-block h-2 w-2 rounded-full ${status === 'open' ? 'bg-basil fl-live-dot' : status === 'down' ? 'bg-tomato' : 'bg-sticker'}`} />
            {status === 'open' ? 'Live' : status === 'down' ? 'Reconnecting…' : 'Connecting…'}
          </span>
          <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-sticker ring-2 ring-basil" />Food</span>
          <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-tomato" />Organizations</span>
          <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-basil" />Volunteers (estimated)</span>
        </div>
      )}
      {error && <div className="absolute inset-x-2 top-2 z-20 rounded-lg bg-paper p-2 text-sm text-tomato-dark shadow">{error.message}</div>}
    </div>
  )
}

// Keep one Leaflet layer per row: create new ones, update changed ones, remove gone ones.
function sync(registry, rows, describe) {
  const seen = new Set()
  for (const row of rows) {
    const d = describe(row)
    if (!d) continue
    seen.add(row.id)
    const entry = registry.get(row.id)
    if (!entry) {
      registry.set(row.id, { layer: d.create(), key: d.key })
    } else if (entry.key !== d.key) {
      d.update(entry.layer)
      entry.key = d.key
    } else if (d.move) {
      d.move(entry.layer)
    }
  }
  for (const [id, entry] of registry) {
    if (!seen.has(id)) {
      if (entry.layer.remove) entry.layer.remove()
      registry.delete(id)
    }
  }
}
