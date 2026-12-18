// Small shared building blocks, in the neo-brutalist style: ink outlines, hard
// offset shadows (.nb / .nb-press in index.css), stickers for status.

import { Link } from 'react-router-dom'
import { Apple, Croissant, CupSoda, IceCreamCone, Loader2, Milk, Minus, Package, Plus, Soup, Utensils } from 'lucide-react'

// Neo-brutalist buttons (nb-press in index.css): ink outline, hard shadow, sink when pressed.
const buttonStyles = {
  primary: 'nb-press bg-basil text-white hover:bg-basil-dark',
  secondary: 'nb-press bg-paper text-ink hover:bg-leaf',
  danger: 'nb-press bg-paper text-tomato hover:bg-tomato hover:text-white',
  ghost: 'text-basil hover:bg-leaf',
  sticker: 'nb-press bg-sticker text-ink hover:brightness-95',
}

export function Button({ variant = 'primary', size = 'md', busy, className = '', children, to, ...props }) {
  const sizes = { sm: 'px-3 py-1.5 text-sm', md: 'px-4 py-2.5', lg: 'px-5 py-3 text-lg' }
  const cls = `inline-flex items-center justify-center gap-2 rounded-md font-bold disabled:cursor-not-allowed disabled:opacity-50 ${variant === 'ghost' ? 'transition-colors' : ''} ${buttonStyles[variant]} ${sizes[size]} ${className}`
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

// Inputs: ink outline; focus lifts them onto a hard shadow, like a pressed button in reverse.
const inputBase = 'w-full rounded-md border-2 border-ink bg-paper px-3 py-2.5 text-base text-ink placeholder:text-muted/70 transition-[box-shadow,transform] duration-100 focus:-translate-x-px focus:-translate-y-px focus:shadow-nb-sm focus:outline-none motion-reduce:transition-none motion-reduce:focus:translate-x-0 motion-reduce:focus:translate-y-0'

export function Input({ error, className = '', ...props }) {
  return <input className={`${inputBase} ${error ? '!border-tomato' : ''} ${className}`} aria-invalid={!!error} {...props} />
}

export function Textarea({ error, className = '', ...props }) {
  return <textarea className={`${inputBase} min-h-24 ${error ? '!border-tomato' : ''} ${className}`} aria-invalid={!!error} {...props} />
}

export function Select({ error, className = '', children, ...props }) {
  return (
    <select className={`${inputBase} ${error ? '!border-tomato' : ''} ${className}`} aria-invalid={!!error} {...props}>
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
            className={`rounded-full border-2 border-ink px-3 py-1 text-sm font-bold transition-[background-color,box-shadow,transform] duration-100 motion-reduce:transition-none ${
              on ? 'bg-basil text-white shadow-nb-sm -translate-x-px -translate-y-px' : 'bg-paper text-ink hover:bg-leaf'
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
        className="nb-press flex h-11 w-11 items-center justify-center rounded-md bg-paper disabled:opacity-40"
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
        className="nb-press flex h-11 w-11 items-center justify-center rounded-md bg-paper disabled:opacity-40"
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
  return <section className={`nb rounded-xl bg-paper ${className}`} {...props}>{children}</section>
}

const categoryIcons = {
  'Cooked meals': Soup,
  Bakery: Croissant,
  'Fruit & vegetables': Apple,
  Dairy: Milk,
  'Packaged food': Package,
  Drinks: CupSoda,
  Desserts: IceCreamCone,
}

/** Category with its icon on a paper-bag tile. */
export function CategoryTag({ category, size = 'sm' }) {
  const Icon = categoryIcons[category] || Utensils
  if (size === 'tile') {
    return (
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-kraft text-kraft-ink" title={category}>
        <Icon size={24} aria-hidden="true" />
        <span className="sr-only">{category}</span>
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded bg-kraft/70 px-2 py-0.5 font-bold text-kraft-ink">
      <Icon size={12} aria-hidden="true" /> {category}
    </span>
  )
}

/** kicker: a small mono label above the title, like the home page's "Live food rescue". */
export function PageHeader({ title, subtitle, actions, kicker }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {kicker && <p className="mb-2 inline-block border-2 border-ink bg-paper px-2 py-0.5 font-mono text-xs font-bold uppercase tracking-[0.18em]">{kicker}</p>}
        <h1 className="font-display text-2xl font-extrabold sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border-2 border-dashed border-ink/60 bg-paper/60 p-6 sm:p-8">
      {Icon && <span className="flex h-12 w-12 -rotate-3 items-center justify-center rounded-lg border-2 border-ink bg-sticker text-ink shadow-nb-sm"><Icon size={24} aria-hidden="true" /></span>}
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
    <div className="rounded-md border-2 border-tomato bg-tomato/5 p-4 text-tomato-dark shadow-[3px_3px_0_0_var(--color-tomato)]" role="alert">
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
  ink: 'bg-ink text-paper',
}

export function Pill({ tone = 'grey', children, className = '' }) {
  return <span className={`inline-flex items-center gap-1 rounded-full border-2 border-ink px-2.5 py-0.5 text-sm font-bold ${pillTones[tone]} ${className}`}>{children}</span>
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

/** Price shown like a shelf price tag: yellow for rescue deals, green for free food. */
export function ModeBadge({ listing }) {
  if (listing.mode === 'RESCUE_DEAL') {
    const off = listing.originalPrice ? Math.round((1 - listing.price / listing.originalPrice) * 100) : null
    return (
      <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="tabular whitespace-nowrap rounded-md border-2 border-ink bg-sticker px-2 py-0.5 font-display font-extrabold text-ink">Rs {listing.price}</span>
        {listing.originalPrice && <span className="tabular whitespace-nowrap text-muted line-through">Rs {listing.originalPrice}</span>}
        {off > 0 && <span className="whitespace-nowrap font-bold text-tomato-dark">{off}% off</span>}
      </span>
    )
  }
  return <span className="rounded-md border-2 border-ink bg-leaf px-2 py-0.5 font-display text-sm font-extrabold text-basil">Free</span>
}
