// In-process event bus for the live map (#4). Services publish *after* their
// transaction commits, so a rolled-back change is never broadcast. One API
// process only: the bus lives in memory.
import { now } from './clock.js';

const subscribers = new Set();
let nextId = 1;

/** to: user ids, for a private event (chat); only those users' live streams get it. */
export function publish(type, data = {}, { to } = {}) {
  const event = { id: nextId++, type, at: now().toISOString(), data, ...(to && { to }) };
  for (const fn of subscribers) {
    try {
      fn(event);
    } catch (err) {
      console.error('[events] subscriber failed:', err.message);
    }
  }
  return event;
}

export function subscribe(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}
