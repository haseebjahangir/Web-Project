// Small shared building blocks. Rounded corners are kept for buttons and the deadline tag;
// most surfaces are plain panels with a hairline border.

import { Link } from 'react-router-dom'
import { Loader2, Minus, Plus } from 'lucide-react'

const buttonStyles = {
  primary: 'bg-basil text-white hover:bg-basil-dark',
  secondary: 'bg-white text-ink border border-line hover:border-basil hover:text-basil',
  danger: 'bg-white text-tomato border border-tomato/40 hover:bg-tomato hover:text-white',
  ghost: 'text-basil hover:bg-leaf',
  sticker: 'bg-sticker text-ink hover:brightness-95',
}

export function Button({ variant = 'primary', size = 'md', busy, className = '', children, to, ...props }) {
  const sizes = { sm: 'px-3 py-1.5 text-sm', md: 'px-4 py-2.5', lg: 'px-5 py-3 text-lg' }
  const cls = `inline-flex items-center justify-center gap-2 rounded-md font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${buttonStyles[variant]} ${sizes[size]} ${className}`
  if (to) {
    return <Link to={to} className={cls} {...props}>{children}</Link>
  }
  return (
    <button className={cls} disabled={busy || props.disabled} {...props}>
      {busy && <Loader2 size={16} className="animate-spin" />}
      {children}
    </button>
  )
}

export function Field({ label, hint, error, children, id }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-bold">{label}</label>
      {children}
      {hint && !error && <p className="text-sm text-muted">{hint}</p>}
      {error && <p className="text-sm font-bold text-tomato" role="alert">{error}</p>}
    </div>
  )
}

const inputBase = 'w-full rounded-md border border-line bg-white px-3 py-2.5 text-base text-ink placeholder:text-muted/70 focus:border-basil focus:outline-none'

export function Input({ error, className = '', ...props }) {
  return <input className={`${inputBase} ${error ? 'border-tomato' : ''} ${className}`} aria-invalid={!!error} {...props} />
}

export function Textarea({ error, className = '', ...props }) {
  return <textarea className={`${inputBase} min-h-24 ${error ? 'border-tomato' : ''} ${className}`} aria-invalid={!!error} {...props} />
}

export function Select({ error, className = '', children, ...props }) {
  return (
    <select className={`${inputBase} ${error ? 'border-tomato' : ''} ${className}`} aria-invalid={!!error} {...props}>
      {children}
    </select>
  )
}

/** Toggle chips for multi-select options such as dietary tags. */
export function ChipGroup({ options, value, onChange, name }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={name}>
      {options.map((o) => {
        const on = value.includes(o)
        return (
          <button
            type="button"
            key={o}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((v) => v !== o) : [...value, o])}
            className={`rounded-full border px-3 py-1 text-sm font-bold transition-colors ${
              on ? 'border-basil bg-basil text-white' : 'border-line bg-white text-ink hover:border-basil'
            }`}
          >
            {o}
          </button>
        )
      })}
    </div>
  )
}

export function QuantityStepper({ value, onChange, min = 1, max, unit }) {
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        className="flex h-11 w-11 items-center justify-center rounded-md border border-line bg-white disabled:opacity-40"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label="Fewer"
      >
        <Minus size={18} />
      </button>
      <div className="min-w-20 text-center">
        <span className="tabular font-display text-2xl font-bold">{value}</span>
        <span className="ml-1 text-muted">{unit}</span>
      </div>
      <button
        type="button"
        className="flex h-11 w-11 items-center justify-center rounded-md border border-line bg-white disabled:opacity-40"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label="More"
      >
        <Plus size={18} />
      </button>
    </div>
  )
}

export function Panel({ className = '', children, ...props }) {
  return <section className={`rounded-lg border border-line bg-white ${className}`} {...props}>{children}</section>
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-line bg-white/60 p-6 sm:p-8">
      {Icon && <Icon size={28} className="text-basil" />}
      <h2 className="text-lg font-bold">{title}</h2>
      {children && <p className="max-w-prose text-muted">{children}</p>}
      {action}
    </div>
  )
}

export function Loading({ label = 'Loading' }) {
  return (
    <div className="flex items-center gap-2 py-10 text-muted" role="status">
      <Loader2 className="animate-spin" size={18} /> {label}…
    </div>
  )
}

export function ErrorNote({ error, onRetry }) {
  if (!error) return null
  return (
    <div className="rounded-md border border-tomato/40 bg-tomato/5 p-4 text-tomato-dark" role="alert">
      <p className="font-bold">{error.message}</p>
      {onRetry && <button className="mt-2 underline" onClick={onRetry}>Try again</button>}
    </div>
  )
}

const pillTones = {
  green: 'bg-leaf text-basil',
  yellow: 'bg-sticker/40 text-ink',
  red: 'bg-tomato/10 text-tomato-dark',
  grey: 'bg-line/60 text-muted',
  ink: 'bg-ink text-white',
}

export function Pill({ tone = 'grey', children, className = '' }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-bold ${pillTones[tone]} ${className}`}>{children}</span>
}

const statusMeta = {
  QUEUED: ['yellow', 'Waiting for allocation'],
  HELD: ['yellow', 'On hold'],
  CONFIRMED: ['green', 'Ready to collect'],
  COLLECTED: ['ink', 'Collected'],
  CANCELLED: ['grey', 'Cancelled'],
  EXPIRED: ['grey', 'Hold ran out'],
  REJECTED: ['red', 'Not allocated'],
  NO_SHOW: ['red', 'Missed pickup'],
  OPEN: ['yellow', 'Needs a volunteer'],
  ACCEPTED: ['green', 'Volunteer on the way'],
  PICKED_UP: ['green', 'Picked up'],
  DELIVERED: ['ink', 'Delivered'],
  ACTIVE: ['green', 'Live'],
  DRAFT: ['yellow', 'Draft'],
  REMOVED: ['grey', 'Removed'],
  PENDING: ['yellow', 'Waiting for review'],
  APPROVED: ['green', 'Verified'],
  RESOLVED: ['grey', 'Resolved'],
  SUSPENDED: ['red', 'Suspended'],
}

export function StatusPill({ status, label }) {
  const [tone, text] = statusMeta[status] || ['grey', status]
  return <Pill tone={tone}>{label || text}</Pill>
}

export function ModeBadge({ listing }) {
  if (listing.mode === 'RESCUE_DEAL') {
    return (
      <span className="inline-flex items-baseline gap-1.5 text-sm">
        <span className="font-bold text-ink">Rs {listing.price}</span>
        {listing.originalPrice && <span className="text-muted line-through">Rs {listing.originalPrice}</span>}
      </span>
    )
  }
  return <span className="text-sm font-bold text-basil">Free</span>
}
