// All times come from the server as ISO strings in UTC.
// They are shown in the listing's own time zone (NFR7), never the device's.

export const PILOT_TZ = 'Asia/Karachi'

// Difference between the server clock and this device's clock, in ms.
// Updated from every API response so countdowns follow the server.
let serverOffsetMs = 0
export function setServerNow(serverNowIso) {
  if (!serverNowIso) return
  serverOffsetMs = new Date(serverNowIso).getTime() - Date.now()
}
export function serverNow() {
  return Date.now() + serverOffsetMs
}

export function formatTime(iso, tz = PILOT_TZ) {
  return new Intl.DateTimeFormat('en-PK', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: tz,
  }).format(new Date(iso))
}

export function formatDateTime(iso, tz = PILOT_TZ) {
  return new Intl.DateTimeFormat('en-PK', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: tz,
  }).format(new Date(iso))
}

export function formatDay(iso, tz = PILOT_TZ) {
  return new Intl.DateTimeFormat('en-PK', { day: 'numeric', month: 'short', timeZone: tz }).format(new Date(iso))
}

/** "1h 40m", "18m", "45s" */
export function formatDuration(ms) {
  if (ms <= 0) return '0m'
  const totalMin = Math.floor(ms / 60000)
  if (totalMin < 1) return `${Math.max(1, Math.floor(ms / 1000))}s`
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  if (h === 0) return `${m}m`
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`
  return m === 0 ? `${h}h` : `${h}h ${m}m`
}

export function timeAgo(iso) {
  const ms = serverNow() - new Date(iso).getTime()
  if (ms < 60000) return 'just now'
  return `${formatDuration(ms)} ago`
}

/** fresh | soon | urgent | gone — drives the deadline tag colour. */
export function urgencyOf(deadlineIso, now = serverNow()) {
  const left = new Date(deadlineIso).getTime() - now
  if (left <= 0) return 'gone'
  if (left <= 30 * 60000) return 'urgent'
  if (left <= 2 * 3600000) return 'soon'
  return 'fresh'
}

/** Value for <input type="datetime-local"> in the pilot time zone. */
export function toLocalInput(iso, tz = PILOT_TZ) {
  const d = new Date(iso)
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz,
    }).formatToParts(d).map((p) => [p.type, p.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}

/** Interpret a datetime-local value as Asia/Karachi (UTC+5, no DST) and return ISO UTC. */
export function fromLocalInput(value) {
  if (!value) return null
  return new Date(`${value}:00+05:00`).toISOString()
}
