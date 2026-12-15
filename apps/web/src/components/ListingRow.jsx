import { Link } from 'react-router-dom'
import { MapPin, Users } from 'lucide-react'
import DeadlineTag from './DeadlineTag.jsx'
import { ListingImage } from './CategoryArt.jsx'
import { CategoryTag, ModeBadge } from './ui.jsx'
import { useNow } from '../lib/hooks.js'
import { formatDuration } from '../lib/time.js'
import { formatKm } from '../lib/format.js'

/** One listing in the browse list. A row, not a card: deadline order is the information. */
export default function ListingRow({ listing, distance = null, index = 0 }) {
  const now = useNow(15000)
  const priorityLeft = listing.priorityEndsAt ? new Date(listing.priorityEndsAt).getTime() - now : 0
  const inPriority = listing.mode === 'DONATION' && !listing.windowClosed && priorityLeft > 0

  return (
    <li className="fl-enter" style={{ '--i': Math.min(index, 10) }}>
      <Link
        to={`/listings/${listing.id}`}
        className="group flex gap-4 px-3 py-4 transition-colors hover:bg-leaf/40 sm:px-4"
      >
        <ListingImage listing={listing} className="hidden h-[72px] w-[72px] shrink-0 self-start rounded-lg ring-1 ring-line sm:block" />
        <DeadlineTag deadline={listing.deadline} left={listing.quantityAvailable} unit={listing.unit} className="w-32 shrink-0 self-start sm:w-36" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h3 className="text-lg font-bold decoration-2 underline-offset-4 group-hover:text-basil group-hover:underline">{listing.title}</h3>
            <ModeBadge listing={listing} />
          </div>
          <p className="mt-0.5 flex min-w-0 items-center gap-1 text-sm text-muted">
            <MapPin size={14} aria-hidden="true" className="shrink-0" />
            <span className="truncate">{listing.provider.name},</span>
            <span className="shrink-0 whitespace-nowrap">{listing.area}</span>
            {distance != null && <span className="shrink-0 whitespace-nowrap font-bold text-basil">· {formatKm(distance)}</span>}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            <CategoryTag category={listing.category} />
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
