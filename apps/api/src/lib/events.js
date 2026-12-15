// In-process event bus for the live map (#4). Services publish *after* their
// transaction commits, so a rolled-back change is never broadcast. One API
// process only: the bus lives in memory.
import { now } from './clock.js';

const subscribers = new Set();
let nextId = 1;

export function publish(type, data = {}) {
  const event = { id: nextId++, type, at: now().toISOString(), data };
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
