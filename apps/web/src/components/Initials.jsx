// A provider's initials in a round badge: the same letters as their pin on the live map.
import { initials } from '@foodloop/shared/geo'

export default function Initials({ name, size = 32, className = '' }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-sticker font-display font-extrabold text-basil ring-2 ring-basil ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  )
}
