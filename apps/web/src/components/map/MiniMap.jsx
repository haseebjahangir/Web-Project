// A small, still map with one provider pin, for a listing's page (#19).
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { initials } from '@foodloop/shared/geo'
import { providerIcon } from './markers.js'

export default function MiniMap({ provider, className = '' }) {
  const box = useRef(null)
  useEffect(() => {
    if (!box.current || provider?.lat == null) return
    const at = [provider.lat, provider.lng]
    const m = L.map(box.current, {
      center: at, zoom: provider.exact ? 15 : 14, zoomControl: false, attributionControl: true,
      dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false,
    })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m)
    L.marker(at, { icon: providerIcon({ ...provider, initials: initials(provider.name), listings: [] }), keyboard: false, interactive: false }).addTo(m)
    return () => m.remove()
  }, [provider?.lat, provider?.lng]) // eslint-disable-line react-hooks/exhaustive-deps
  if (provider?.lat == null) return null
  return (
    <div className={`relative overflow-hidden rounded-xl ring-1 ring-line ${className}`}>
      <div ref={box} className="h-[200px] w-full" role="img" aria-label={`Map showing ${provider.name}${provider.exact ? '' : ` (sector ${provider.area})`}`} />
      {!provider.exact && <p className="absolute bottom-1 left-2 z-[400] rounded bg-white/90 px-1.5 text-xs text-muted">Approximate: {provider.area} sector</p>}
    </div>
  )
}
