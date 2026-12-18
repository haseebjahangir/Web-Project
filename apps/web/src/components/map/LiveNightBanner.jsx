// Caption over the map while Live Night plays.
export default function LiveNightBanner({ step, className = 'left-1/2 top-2 w-[min(32rem,calc(100%-1rem))] -translate-x-1/2' }) {
  const done = step.index >= step.total
  return (
    <div className={`pointer-events-none absolute z-20 rounded-xl ${className} bg-basil px-4 py-2 text-white shadow-lg`} role="status" aria-live="polite">
      <p className="text-xs font-semibold uppercase tracking-wide text-sticker">Live Night · {Math.min(step.index, step.total)} of {step.total}</p>
      <p className="font-display text-base font-bold">{step.label}</p>
      {!done && <div className="mt-1 h-1 overflow-hidden rounded bg-paper/20"><div className="h-full bg-sticker transition-all" style={{ width: `${(step.index / step.total) * 100}%` }} /></div>}
    </div>
  )
}
