// Tap the map to set an exact location. Starts on the chosen area's centre.
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { AREA_CENTERS, ISLAMABAD_BOUNDS } from '@foodloop/shared/geo'

const inBounds = ({ lat, lng }) => lat > ISLAMABAD_BOUNDS.south && lat < ISLAMABAD_BOUNDS.north && lng > ISLAMABAD_BOUNDS.west && lng < ISLAMABAD_BOUNDS.east

export default function LocationPicker({ area, value, onChange, className = '' }) {
  const box = useRef(null)
  const map = useRef(null)
  const pin = useRef(null)
  const change = useRef(onChange)
  change.current = onChange

  useEffect(() => {
    const centre = AREA_CENTERS[area] || { lat: 33.69, lng: 73.04 }
    const m = L.map(box.current, { center: [centre.lat, centre.lng], zoom: 14, scrollWheelZoom: false })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap contributors' }).addTo(m)
    m.on('click', (e) => {
      const p = { lat: +e.latlng.lat.toFixed(5), lng: +e.latlng.lng.toFixed(5) }
      if (inBounds(p)) change.current(p)
    })
    map.current = m
    return () => {
      m.remove()
      map.current = null
      pin.current = null
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Follow the area dropdown until a pin is set.
  useEffect(() => {
    const c = AREA_CENTERS[area]
    if (map.current && c && !value) map.current.setView([c.lat, c.lng], 14)
  }, [area, value])

  useEffect(() => {
    if (!map.current) return
    if (!value) {
      pin.current?.remove()
      pin.current = null
      return
    }
    if (!pin.current) {
      pin.current = L.marker([value.lat, value.lng], {
        icon: L.divIcon({ className: 'fl-marker', html: '<div class="fl-pin fl-pin--provider"><span class="fl-pin__body">●</span></div>', iconSize: [34, 34], iconAnchor: [17, 17] }),
      }).addTo(map.current)
    } else {
      pin.current.setLatLng([value.lat, value.lng])
    }
  }, [value])

  return (
    <div className={className}>
      <div ref={box} className="fl-map h-56 overflow-hidden rounded-xl ring-1 ring-line" aria-label="Map: tap to set your location" />
      <p className="mt-1 text-sm text-muted">
        {value ? 'Pin set. Tap again to move it.' : 'Optional: tap the map where you are. Otherwise we use the centre of your sector.'}
      </p>
    </div>
  )
}
