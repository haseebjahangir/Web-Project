import { Navigation } from 'lucide-react'
import { directionsUrl } from '../lib/directions.js'

/** "Get directions" to a pickup: the provider's pin if it has one, else the listing's address. */
export default function DirectionsLink({ provider, address, area, className = '' }) {
  const href = directionsUrl({ lat: provider?.lat, lng: provider?.lng, address, area })
  if (!href) return null
  return (
    <a href={href} target="_blank" rel="noopener noreferrer"
      className={`nb-press inline-flex items-center gap-1.5 rounded-md bg-paper px-3 py-1.5 text-sm font-bold text-ink hover:bg-leaf ${className}`}>
      <Navigation size={15} aria-hidden="true" /> Get directions<span className="sr-only"> (opens Google Maps)</span>
    </a>
  )
}
