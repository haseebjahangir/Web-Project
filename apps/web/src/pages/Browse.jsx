import { useState } from 'react'
import { Search, SlidersHorizontal, UtensilsCrossed } from 'lucide-react'
import { api } from '../lib/api.js'
import { useApi } from '../lib/hooks.js'
import { AREAS, CATEGORIES, DIETARY } from '../lib/constants.js'
import { useAuth } from '../auth/AuthContext.jsx'
import ListingRow from '../components/ListingRow.jsx'
import { ChipGroup, EmptyState, ErrorNote, Input, Loading, PageHeader, Select } from '../components/ui.jsx'

export default function Browse() {
  const { user } = useAuth()
  const [filters, setFilters] = useState({ area: '', category: '', mode: '', dietary: [], q: '', sort: 'deadline' })
  const [showFilters, setShowFilters] = useState(false)
  const set = (k, v) => setFilters((f) => ({ ...f, [k]: v }))

  const query = { ...filters, dietary: filters.dietary.join(',') }
  const { data, loading, error, reload } = useApi(() => api.listings(query), [JSON.stringify(query)], { interval: 15000 })

  const filterPanel = (
    <div className="flex flex-col gap-5">
      <div>
        <label htmlFor="f-area" className="mb-1 block font-bold">Area</label>
        <Select id="f-area" value={filters.area} onChange={(e) => set('area', e.target.value)}>
          <option value="">All of Islamabad</option>
          {AREAS.map((a) => <option key={a}>{a}</option>)}
        </Select>
      </div>
      <div>
        <label htmlFor="f-type" className="mb-1 block font-bold">Type</label>
        <Select id="f-type" value={filters.mode} onChange={(e) => set('mode', e.target.value)}>
          <option value="">Free and discounted</option>
          <option value="DONATION">Free donations</option>
          <option value="RESCUE_DEAL">Rescue deals</option>
        </Select>
      </div>
      <div>
        <label htmlFor="f-cat" className="mb-1 block font-bold">Category</label>
        <Select id="f-cat" value={filters.category} onChange={(e) => set('category', e.target.value)}>
          <option value="">Any category</option>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </Select>
      </div>
      <div>
        <p className="mb-2 font-bold">Dietary</p>
        <ChipGroup name="Dietary" options={DIETARY} value={filters.dietary} onChange={(v) => set('dietary', v)} />
      </div>
      <div>
        <label htmlFor="f-sort" className="mb-1 block font-bold">Sort by</label>
        <Select id="f-sort" value={filters.sort} onChange={(e) => set('sort', e.target.value)}>
          <option value="deadline">Closing soonest</option>
          <option value="newest">Newest first</option>
        </Select>
      </div>
    </div>
  )

  const items = data?.items || []

  return (
    <div>
      <PageHeader
        title="Food available now"
        subtitle={
          user?.role === 'ORGANIZATION'
            ? 'As a verified organization you get first pick on donations during their priority window.'
            : 'Reserve a share, then collect it before the deadline on its tag.'
        }
      />

      <div className="grid gap-8 md:grid-cols-[15rem_1fr]">
        <aside className="hidden md:block">{filterPanel}</aside>

        <div>
          <div className="mb-4 flex gap-2">
            <div className="relative flex-1">
              <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
              <Input
                type="search"
                placeholder="Search food or provider"
                aria-label="Search food or provider"
                value={filters.q}
                onChange={(e) => set('q', e.target.value)}
                className="pl-10"
              />
            </div>
            <button
              className="flex items-center gap-2 rounded-md border border-line bg-white px-3 font-bold md:hidden"
              onClick={() => setShowFilters((s) => !s)}
              aria-expanded={showFilters}
            >
              <SlidersHorizontal size={18} /> Filters
            </button>
          </div>
          {showFilters && <div className="mb-6 rounded-lg border border-line bg-white p-4 md:hidden">{filterPanel}</div>}

          <ErrorNote error={error} onRetry={reload} />
          {loading && !data ? (
            <Loading label="Finding food" />
          ) : items.length === 0 ? (
            <EmptyState icon={UtensilsCrossed} title={filters.area ? `Nothing listed in ${filters.area} right now` : 'Nothing matches these filters'}>
              Most food is posted after lunch and after 9 pm. Try another area or clear the filters.
            </EmptyState>
          ) : (
            <>
              <p className="tabular mb-2 text-sm text-muted">{items.length} listing{items.length === 1 ? '' : 's'}</p>
              <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">{items.map((l) => <ListingRow key={l.id} listing={l} />)}</ul>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
