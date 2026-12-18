// "Get directions": opens Google Maps (the app on phones) with the pickup as the destination.
const BASE = 'https://www.google.com/maps/dir/?api=1'

/** place: { lat?, lng?, address?, area? } — the exact pin if known, else the address in Islamabad. */
export function directionsUrl(place) {
  if (!place) return null
  let destination
  if (Number.isFinite(place.lat) && Number.isFinite(place.lng)) {
    destination = `${place.lat},${place.lng}`
  } else if (place.address) {
    const parts = [place.address]
    if (place.area && !place.address.includes(place.area)) parts.push(place.area)
    parts.push('Islamabad')
    destination = parts.join(', ')
  } else {
    return null
  }
  return `${BASE}&destination=${encodeURIComponent(destination)}&travelmode=driving`
}
