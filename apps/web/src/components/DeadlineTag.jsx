// The signature element: a "reduced" sticker showing what's left and how long remains.
// Colour shifts fresh → soon → urgent → gone, and every state also says it in words.

import { Clock, AlarmClock, Ban } from 'lucide-react'
import { useNow } from '../lib/hooks.js'
import { formatDuration, urgencyOf } from '../lib/time.js'

const styles = {
  fresh: 'bg-leaf text-basil',
  soon: 'bg-sticker text-ink',
  urgent: 'bg-tomato text-white',
  gone: 'bg-line text-muted',
}

export default function DeadlineTag({ deadline, left, unit = 'portions', size = 'md', className = '', tilt = false }) {
  const now = useNow(1000)
  const state = urgencyOf(deadline, now)
  const remaining = new Date(deadline).getTime() - now
  const Icon = state === 'gone' ? Ban : state === 'urgent' ? AlarmClock : Clock
  const big = size === 'lg'

  const timeText = state === 'gone' ? 'Closed' : `${formatDuration(remaining)} left`
  const qtyText = left === 0 ? 'All taken' : left !== undefined ? `${left} ${unit}` : null

  return (
    <div className={`${state === 'gone' ? '' : 'sticker-lift'} inline-flex ${tilt ? '-rotate-2' : ''} ${className}`}>
    <div
      className={`deadline-tag flex w-full flex-col items-start ${big ? 'gap-0.5 px-4 py-3' : 'px-2.5 py-1.5'} ${styles[state]}`}
      aria-label={[qtyText, timeText].filter(Boolean).join(', ')}
    >
      {qtyText && (
        <span className={`tabular font-display font-extrabold leading-none ${big ? 'text-3xl' : 'text-lg'} ${left === 0 ? 'line-through decoration-2' : ''}`}>
          {qtyText}
        </span>
      )}
      <span className={`tabular inline-flex items-center gap-1 font-bold ${big ? 'text-base' : 'text-xs'}`}>
        <Icon size={big ? 16 : 12} aria-hidden="true" />
        {timeText}
      </span>
    </div>
    </div>
  )
}
