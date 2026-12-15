// "Why?" under an allocated reservation: the allocation engine's reasoning in plain words (#6).
export default function WhyPanel({ reasons, className = '' }) {
  if (!reasons?.length) return null
  return (
    <details className={`group text-sm ${className}`}>
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 font-semibold text-basil underline-offset-4 hover:underline">
        Why?
        <span aria-hidden="true" className="transition-transform group-open:rotate-90">›</span>
      </summary>
      <ul className="mt-1.5 space-y-0.5 rounded-lg bg-leaf/60 px-3 py-2 text-ink">
        {reasons.map((x) => <li key={x}>{x}</li>)}
      </ul>
    </details>
  )
}
