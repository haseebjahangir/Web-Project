// Map geometry shared by the API and the web app. Plain math, no dependencies.

// Approximate centres of the pilot areas. A profile without an exact point is
// placed here.
export const AREA_CENTERS = {
  'G-9': { lat: 33.688, lng: 73.029 },
  'G-11': { lat: 33.669, lng: 72.999 },
  'F-6': { lat: 33.729, lng: 73.075 },
  'F-7': { lat: 33.72, lng: 73.056 },
  'F-10': { lat: 33.695, lng: 73.013 },
  'I-8': { lat: 33.668, lng: 73.075 },
  'Blue Area': { lat: 33.71, lng: 73.06 },
  'E-11': { lat: 33.698, lng: 72.975 },
  'DHA Phase 2': { lat: 33.53, lng: 73.16 },
};

export const ISLAMABAD_BOUNDS = { south: 33.45, west: 72.8, north: 33.9, east: 73.3 };

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Where to put someone on the map: their exact point, else their area's centre, else nowhere. */
export function pointFor({ lat, lng, area } = {}) {
  if (isNum(lat) && isNum(lng)) return { lat, lng, exact: true };
  const c = AREA_CENTERS[area];
  return c ? { ...c, exact: false } : null;
}

/** Great-circle distance in kilometres. */
export function distanceKm(a, b) {
  const R = 6371;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** A gentle curve from a to b (bowed to the left of the direction of travel), as [lat, lng] pairs. */
export function arcPoints(from, to, steps = 32) {
  const dLat = to.lat - from.lat;
  const dLng = to.lng - from.lng;
  const ctrl = { lat: (from.lat + to.lat) / 2 + dLng * 0.15, lng: (from.lng + to.lng) / 2 - dLat * 0.15 };
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const u = 1 - t;
    pts.push([
      u * u * from.lat + 2 * u * t * ctrl.lat + t * t * to.lat,
      u * u * from.lng + 2 * u * t * ctrl.lng + t * t * to.lng,
    ]);
  }
  return pts;
}

/** How far along a journey is, from 0 to 1, whatever the clock does. */
export function progressBetween(startMs, durationMs, nowMs) {
  if (!(durationMs > 0)) return nowMs >= startMs ? 1 : 0;
  return Math.min(1, Math.max(0, (nowMs - startMs) / durationMs));
}

/** Estimated travel time in minutes at an average city speed. */
export function travelMinutes(from, to, kmh = 20) {
  return (distanceKm(from, to) / kmh) * 60;
}

/** Up to two letters for a map pin or avatar: "Karachi Grill" → "KG". */
export function initials(name = '') {
  return name
    .split(/\s+/)
    .filter((w) => /^[\p{L}\p{N}]/u.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}
