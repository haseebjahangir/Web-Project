import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { LocateFixed, Search, SlidersHorizontal, UtensilsCrossed } from 'lucide-react'
import { distanceKm } from '@foodloop/shared/geo'
import { useMyPoint } from '../lib/useMyPoint.js'
import { api } from '../lib/api.js'
import { useApi } from '../lib/hooks.js'
import { AREAS, CATEGORIES, DIETARY } from '../lib/constants.js'
import { useAuth } from '../auth/AuthContext.jsx'
import ListingRow from '../components/ListingRow.jsx'
import FollowButton from '../components/FollowButton.jsx'
import { useT } from '../lib/i18n.jsx'
import { ChipGroup, EmptyState, ErrorNote, Input, Loading, PageHeader, Select } from '../components/ui.jsx'

export default function Browse() {
  const { user } = useAuth()
  const t = useT()
  // The type (free / rescue deal) lives in the address, so the home page cards can link straight to it.
  const [params, setParams] = useSearchParams()
  const mode = ['DONATION', 'RESCUE_DEAL'].includes(params.get('mode')) ? params.get('mode') : ''
  const [rest, setRest] = useState({ area: '', category: '', dietary: [], q: '', sort: 'deadline' })
  const filters = { ...rest, mode }
  const [showFilters, setShowFilters] = useState(false)
  const set = (k, v) => {
    if (k !== 'mode') return setRest((f) => ({ ...f, [k]: v }))
    setParams((p) => {
      const next = new URLSearchParams(p)
      if (v) next.set('mode', v)
      else next.delete('mode')
      return next
    }, { replace: true })
  }

  const { point, source, askDevice, problem } = useMyPoint()
  // "Nearest" is sorted here; the API still returns closing-soonest order.
  const query = { ...filters, sort: filters.sort === 'nearest' ? 'deadline' : filters.sort, dietary: filters.dietary.join(',') }
  const { data, loading, error, reload } = useApi(() => api.listings(query), [JSON.stringify(query)], {
    interval: 15000,
    liveTypes: ['listing.posted', 'listing.updated', 'listing.expired'],
  })

  const filterPanel = (
    <div className="flex flex-col gap-5">
      <div>
        <label htmlFor="f-area" className="mb-1 block font-bold">{t('browse.area')}</label>
        <Select id="f-area" value={filters.area} onChange={(e) => set('area', e.target.value)}>
          <option value="">{t('browse.allIslamabad')}</option>
          {AREAS.map((a) => <option key={a}>{a}</option>)}
        </Select>
      </div>
      <div>
        <label htmlFor="f-type" className="mb-1 block font-bold">{t('browse.type')}</label>
        <Select id="f-type" value={filters.mode} onChange={(e) => set('mode', e.target.value)}>
          <option value="">{t('browse.anyType')}</option>
          <option value="DONATION">{t('browse.free')}</option>
          <option value="RESCUE_DEAL">{t('browse.deals')}</option>
        </Select>
      </div>
      <div>
        <label htmlFor="f-cat" className="mb-1 block font-bold">{t('browse.category')}</label>
        <Select id="f-cat" value={filters.category} onChange={(e) => set('category', e.target.value)}>
          <option value="">{t('browse.anyCategory')}</option>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </Select>
        {filters.category && <FollowButton what={{ category: filters.category }} label={filters.category.toLowerCase()} className="mt-2" />}
      </div>
      <div>
        <p className="mb-2 font-bold">{t('browse.dietary')}</p>
        <ChipGroup name="Dietary" options={DIETARY} value={filters.dietary} onChange={(v) => set('dietary', v)} />
      </div>
      <div>
        <label htmlFor="f-sort" className="mb-1 block font-bold">{t('browse.sort')}</label>
        <Select id="f-sort" value={filters.sort} onChange={(e) => set('sort', e.target.value)}>
          <option value="deadline">{t('browse.soonest')}</option>
          <option value="newest">{t('browse.newest')}</option>
          {point && <option value="nearest">Nearest to {source === 'device' ? 'you' : 'your area'}</option>}
        </Select>
      </div>
      <div>
        <button type="button" onClick={askDevice} className="inline-flex items-center gap-1.5 text-sm font-bold text-basil hover:underline">
          <LocateFixed size={16} aria-hidden="true" /> {source === 'device' ? 'Using your location' : 'Use my location'}
        </button>
        {problem && <p className="mt-1 text-xs text-muted" role="status">{problem}</p>}
      </div>
    </div>
  )

  const withDistance = (data?.items || []).map((l) => ({ l, d: point && l.provider?.lat != null ? distanceKm(point, l.provider) : null }))
  if (filters.sort === 'nearest' && point) withDistance.sort((a, b) => (a.d ?? Infinity) - (b.d ?? Infinity))
  const items = withDistance.map((x) => x.l)

  return (
    <div>
      <PageHeader kicker={t('browse.kicker')}
        title={t(mode === 'DONATION' ? 'browse.titleFree' : mode === 'RESCUE_DEAL' ? 'browse.titleDeals' : 'browse.titleAll')}
        subtitle={
          user?.role === 'ORGANIZATION'
            ? t('browse.subtitleOrg')
            : t('browse.subtitle')
        }
      />

      <div className="grid gap-8 md:grid-cols-[15rem_1fr]">
        <aside className="hidden md:block">{filterPanel}</aside>

        <div className="min-w-0">
          <div className="mb-4 flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
              <Input
                type="search"
                placeholder={t('browse.search')}
                aria-label={t('browse.search')}
                value={filters.q}
                onChange={(e) => set('q', e.target.value)}
                className="pl-10"
              />
            </div>
            <button
              className="nb-press flex shrink-0 items-center gap-2 rounded-md bg-paper px-3 font-bold md:hidden"
              onClick={() => setShowFilters((s) => !s)}
              aria-expanded={showFilters}
            >
              <SlidersHorizontal size={18} /> {t('browse.filters')}
            </button>
          </div>
          {showFilters && <div className="mb-6 nb rounded-lg bg-paper p-4 md:hidden">{filterPanel}</div>}

          <ErrorNote error={error} onRetry={reload} />
          {loading && !data ? (
            <Loading label="Finding food" />
          ) : items.length === 0 ? (
            <EmptyState icon={UtensilsCrossed} title={filters.area ? t('browse.emptyArea', { area: filters.area }) : t('browse.empty')}>
              {t('browse.emptyBody')}
            </EmptyState>
          ) : (
            <>
              <p className="tabular mb-2 text-sm text-muted">{items.length} listing{items.length === 1 ? '' : 's'}</p>
              <ul className="divide-y divide-line overflow-hidden nb rounded-xl bg-paper">{withDistance.map(({ l, d }, i) => <ListingRow key={l.id} listing={l} distance={d} index={i} />)}</ul>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
