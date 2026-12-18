// Pickup ratings: a provider's average, and the form a recipient fills after collecting.
import { useState } from 'react'
import { Star } from 'lucide-react'
import { api } from '../lib/api.js'
import { useToast } from './Toast.jsx'

/** "★ 4.3 (12)": the provider's average. Nothing before the first rating. */
export function ProviderRating({ rating, className = '' }) {
  if (!rating) return null
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap text-sm font-bold text-ink ${className}`}
      title={`${rating.asDescribedPct}% said the food was as described${rating.onTimePct != null ? `; ${rating.onTimePct}% said the pickup was on time` : ''}`}>
      <Star size={14} className="fill-sticker text-ink" aria-hidden="true" />
      <span className="tabular">{rating.average.toFixed(1)}</span>
      <span className="font-normal text-muted">({rating.count}<span className="sr-only"> ratings</span>)</span>
    </span>
  )
}

export function StarsShown({ stars }) {
  return (
    <span className="inline-flex" role="img" aria-label={`${stars} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={14} aria-hidden="true" className={n <= stars ? 'fill-sticker text-ink' : 'text-muted/50'} />)}
    </span>
  )
}

/** Shown on a collected pickup that has no rating yet. */
export function RatePickup({ reservationId, onDone }) {
  const toast = useToast()
  const [stars, setStars] = useState(0)
  const [asDescribed, setAsDescribed] = useState(null)
  const [onTime, setOnTime] = useState(null) // optional
  const [busy, setBusy] = useState(false)
  const ready = stars > 0 && asDescribed !== null

  const submit = async (e) => {
    e.preventDefault()
    if (!ready) return
    setBusy(true)
    try {
      await api.ratePickup(reservationId, { stars, asDescribed, ...(onTime === null ? {} : { onTime }) })
      toast('Thanks for rating. It helps others choose.')
      onDone?.()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
      <fieldset className="flex items-center gap-1">
        <legend className="sr-only">How was this pickup?</legend>
        <span className="mr-1 text-sm font-bold">Rate it:</span>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer rounded p-0.5 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-sticker">
            <input type="radio" name={`stars-${reservationId}`} value={n} checked={stars === n} onChange={() => setStars(n)} className="sr-only" />
            <Star size={22} aria-hidden="true" className={n <= stars ? 'fill-sticker text-ink' : 'text-muted'} />
            <span className="sr-only">{n} {n === 1 ? 'star' : 'stars'}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="flex items-center gap-2 text-sm">
        <legend className="sr-only">Was the food as described?</legend>
        <span className="font-bold">As described?</span>
        {[[true, 'Yes'], [false, 'No']].map(([v, label]) => (
          <button key={label} type="button" aria-pressed={asDescribed === v} onClick={() => setAsDescribed(v)}
            className={`nb-press rounded-md px-2.5 py-0.5 font-bold ${asDescribed === v ? 'bg-basil text-white' : 'bg-paper'}`}>{label}</button>
        ))}
      </fieldset>
      <fieldset className="flex items-center gap-2 text-sm">
        <legend className="sr-only">Was the food ready on time? (optional)</legend>
        <span className="font-bold">On time?</span>
        {[[true, 'Yes'], [false, 'No']].map(([v, label]) => (
          <button key={label} type="button" aria-pressed={onTime === v} onClick={() => setOnTime(onTime === v ? null : v)}
            className={`nb-press rounded-md px-2.5 py-0.5 font-bold ${onTime === v ? 'bg-basil text-white' : 'bg-paper'}`}>{label}</button>
        ))}
      </fieldset>
      <button type="submit" disabled={!ready || busy} className="nb-press rounded-md bg-sticker px-3 py-1 text-sm font-bold text-ink disabled:opacity-50">Send</button>
    </form>
  )
}
