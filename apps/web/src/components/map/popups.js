// Popup HTML for the live map. Kept apart from Leaflet so it can be tested without a browser.

export function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

// Only files the API stored; anything else is ignored rather than escaped into an attribute.
const UPLOAD = /^\/uploads\/[\w.-]+$/
const photoTag = (url) => (url && UPLOAD.test(url) ? `<img src="${url}" alt="" class="fl-popup__photo" loading="lazy" width="40" height="40">` : '')

export function providerPopup(p) {
  const items = p.listings.length
    ? p.listings
      .map((l) => `<li>${photoTag(l.imageUrl)}<a href="/listings/${l.id}">${escapeHtml(l.title)}</a> <span class="fl-popup__qty">${l.quantityAvailable} ${escapeHtml(l.unit)} left</span></li>`)
      .join('')
    : '<li class="fl-popup__none">Nothing listed right now.</li>'
  return `<div class="fl-popup"><strong>${escapeHtml(p.name)}</strong><span class="fl-popup__area">${escapeHtml(p.area)}</span><ul>${items}</ul></div>`
}

export function orgPopup(o) {
  const waiting = o.queued ? `<span class="fl-popup__qty">Waiting for ${o.queued} donation${o.queued === 1 ? '' : 's'}</span>` : ''
  return `<div class="fl-popup"><strong>${escapeHtml(o.name)}</strong><span class="fl-popup__area">${escapeHtml(o.area)} · welfare organization</span>${waiting}</div>`
}
