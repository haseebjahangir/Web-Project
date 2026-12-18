// GET /live: a public Server-Sent Events stream of platform activity.
import { Router } from 'express';
import { subscribe } from '../../lib/events.js';
import { optionalAuth } from '../../middleware/auth.js';
import { mapSnapshot } from './map.service.js';

export const liveRouter = Router();

// Each open stream holds a socket; past this many, new ones are told to come back later.
let cap = Number(process.env.LIVE_MAX_CONNECTIONS) || 500;
let connections = 0;
export const setLiveCap = (n) => { cap = n; };
export const liveConnectionCount = () => connections;

export function openLiveStream(req, res) {
  if (connections >= cap) {
    res.status(503).json({ error: { code: 'BUSY', message: 'The live feed is full right now. Try again in a minute.' } });
    return;
  }
  connections += 1;
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no', // stop proxies from buffering the stream
  });
  res.flushHeaders();
  res.write('retry: 2000\n: connected\n\n');

  // Signed in (the login cookie travels with the stream): private events addressed to
  // this user come through too. Everyone else gets public events only.
  // A suspended account keeps public events only.
  const userId = req.user?.status === 'SUSPENDED' ? undefined : req.user?.id;
  const off = subscribe(({ to, ...e }) => {
    if (to && !to.includes(userId)) return;
    res.write(`id: ${e.id}\nevent: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
  });
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => {
    connections -= 1;
    clearInterval(ping);
    off();
  });
}

liveRouter.get('/live', optionalAuth, openLiveStream);

liveRouter.get('/map', async (_req, res) => {
  res.json(await mapSnapshot());
});
