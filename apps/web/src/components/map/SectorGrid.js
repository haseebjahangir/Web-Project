// Fallback when map tiles can't load (no internet in the room): draw the
// pilot sectors as labelled blocks, so pins and movement still make sense.
import L from 'leaflet'
import { AREA_CENTERS } from '@foodloop/shared/geo'

const HALF = 0.011 // about 1.2 km: roughly half a sector

export function addSectorGrid(map) {
  const group = L.layerGroup()
  for (const [name, c] of Object.entries(AREA_CENTERS)) {
    L.rectangle([[c.lat - HALF, c.lng - HALF], [c.lat + HALF, c.lng + HALF]], { className: 'fl-sector', interactive: false }).addTo(group)
    L.marker([c.lat + HALF * 0.7, c.lng - HALF * 0.85], {
      interactive: false,
      icon: L.divIcon({ className: 'fl-sector-label', html: name, iconSize: [90, 16], iconAnchor: [0, 0] }),
    }).addTo(group)
  }
  group.addTo(map)
  return () => group.remove()
}
