// Shown over the map for a few seconds when the allocation engine shares out a donation.
export default function DecisionCard({ decision }) {
  const results = decision.results.filter((r) => r.organization)
  if (!results.length) return null
  return (
    <div className="fl-pop-in absolute right-2 top-2 z-[600] w-72 max-w-[calc(100%-1rem)] rounded-xl bg-white p-3 text-sm shadow-lg ring-1 ring-line" role="status">
      <p className="font-display text-base font-bold text-basil">Allocation decided</p>
      <ol className="mt-2 space-y-2">
        {results.map((r, i) => (
          <li key={r.organization.id}>
            <p className="font-semibold">
              {i + 1}. {r.organization.name}: {r.granted ? `${r.granted} of ${r.requested}` : 'none this time'}
            </p>
            {r.reasons?.length > 0 && <p className="text-xs text-muted">{r.reasons.slice(1).join(' ')}</p>}
          </li>
        ))}
      </ol>
    </div>
  )
}
