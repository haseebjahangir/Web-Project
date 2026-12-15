// Leaflet marker icons for the live map, as small HTML badges styled in index.css.
import L from 'leaflet'
import { escapeHtml } from './popups.js'

export function providerIcon(p, { lit = false } = {}) {
  const cls = ['fl-pin', 'fl-pin--provider', lit && 'is-lit', p.dim && 'is-dim'].filter(Boolean).join(' ')
  const count = p.listings?.length ? `<span class="fl-pin__count">${p.listings.length}</span>` : ''
  return L.divIcon({
    className: 'fl-marker',
    html: `<div class="${cls}" title="${escapeHtml(p.name)}"><span class="fl-pin__ripple"></span><span class="fl-pin__body">${escapeHtml(p.initials)}</span>${count}</div>`,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    popupAnchor: [0, -18],
  })
}

const HOME_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z" fill="currentColor"/></svg>'

export function orgIcon(o, { pulse = false } = {}) {
  const cls = ['fl-pin', 'fl-pin--org', pulse && 'is-pulse'].filter(Boolean).join(' ')
  return L.divIcon({
    className: 'fl-marker',
    html: `<div class="${cls}" title="${escapeHtml(o.name)}"><span class="fl-pin__ring"></span><span class="fl-pin__body">${HOME_SVG}</span></div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -16],
  })
}

export function volunteerIcon() {
  return L.divIcon({
    className: 'fl-marker',
    html: '<div class="fl-dot" title="A volunteer"><span class="fl-dot__core"></span></div>',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  })
}

export { escapeHtml, providerPopup, orgPopup } from './popups.js'
