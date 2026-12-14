import { Link } from 'react-router-dom'
import { MapPin, Users } from 'lucide-react'
import DeadlineTag from './DeadlineTag.jsx'
import { ModeBadge } from './ui.jsx'
import { useNow } from '../lib/hooks.js'
import { formatDuration } from '../lib/time.js'

/** One listing in the browse list. A row, not a card: deadline order is the information. */
export default function ListingRow({ listing }) {
  const now = useNow(15000)
  const priorityLeft = listing.priorityEndsAt ? new Date(listing.priorityEndsAt).getTime() - now : 0
  const inPriority = listing.mode === 'DONATION' && !listing.windowClosed && priorityLeft > 0

  return (
    <li>
      <Link
        to={`/listings/${listing.id}`}
        className="group flex gap-4 border-b border-line px-1 py-4 transition-colors hover:bg-white sm:px-3"
      >
        <DeadlineTag deadline={listing.deadline} left={listing.quantityAvailable} unit={listing.unit} className="w-32 shrink-0 self-start sm:w-36" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h3 className="text-lg font-bold group-hover:text-basil">{listing.title}</h3>
            <ModeBadge listing={listing} />
          </div>
          <p className="mt-0.5 flex items-center gap-1 text-sm text-muted">
            <MapPin size={14} aria-hidden="true" /> {listing.provider.name}, {listing.area}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            <span className="rounded bg-crate px-2 py-0.5 font-bold text-muted">{listing.category}</span>
            {listing.dietary.map((d) => (
              <span key={d} className="rounded bg-leaf px-2 py-0.5 font-bold text-basil">{d}</span>
            ))}
            {inPriority && (
              <span className="inline-flex items-center gap-1 rounded bg-ink px-2 py-0.5 font-bold text-white">
                <Users size={12} aria-hidden="true" /> Organizations first, {formatDuration(priorityLeft)}
              </span>
            )}
          </div>
        </div>
      </Link>
    </li>
  )
}
