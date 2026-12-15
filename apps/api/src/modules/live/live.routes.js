// GET /live: a public Server-Sent Events stream of platform activity.
import { Router } from 'express';
import { subscribe } from '../../lib/events.js';
import { mapSnapshot } from './map.service.js';

export const liveRouter = Router();

liveRouter.get('/live', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no', // stop proxies from buffering the stream
  });
  res.flushHeaders();
  res.write('retry: 2000\n: connected\n\n');

  const off = subscribe((e) => {
    res.write(`id: ${e.id}\nevent: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
  });
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => {
    clearInterval(ping);
    off();
  });
});

liveRouter.get('/map', async (_req, res) => {
  res.json(await mapSnapshot());
});
