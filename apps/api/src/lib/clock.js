// The server clock is the only authority for deadlines (NFR7). Every rule that
// compares against "now" calls now() instead of new Date(), so tests and the
// demo can move time forward without waiting.
let offsetMs = 0;

export function now() {
  return new Date(Date.now() + offsetMs);
}

export function advanceClock(minutes) {
  offsetMs += minutes * 60_000;
  return now();
}

export function resetClock() {
  offsetMs = 0;
}

export function clockOffsetMs() {
  return offsetMs;
}

export function clockOffsetMinutes() {
  return Math.round(offsetMs / 60_000);
}

export const minutes = (n) => n * 60_000;
