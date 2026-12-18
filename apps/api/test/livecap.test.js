// The live stream refuses connections past its cap, so a flood cannot exhaust the server.
import { describe, it, expect, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { openLiveStream, setLiveCap, liveConnectionCount } from '../src/modules/live/live.routes.js';

const fakeRes = () => {
  const r = { statusCode: 200, headers: {}, body: '' };
  r.set = (h) => Object.assign(r.headers, h); r.flushHeaders = () => {}; r.write = (s) => { r.body += s; };
  r.status = (c) => { r.statusCode = c; return r; }; r.json = (b) => { r.body = JSON.stringify(b); return r; };
  return r;
};
const open = [];
afterEach(() => { open.splice(0).forEach((q) => q.emit('close')); setLiveCap(500); });

describe('live stream cap', () => {
  it('answers 503 once the cap is reached, and takes new ones again after a close', () => {
    setLiveCap(2);
    for (let i = 0; i < 2; i += 1) { const q = new EventEmitter(); open.push(q); openLiveStream(q, fakeRes()); }
    expect(liveConnectionCount()).toBe(2);
    const over = fakeRes();
    openLiveStream(new EventEmitter(), over);
    expect(over.statusCode).toBe(503);
    open.shift().emit('close');
    const again = fakeRes();
    const q = new EventEmitter(); open.push(q);
    openLiveStream(q, again);
    expect(again.statusCode).toBe(200);
    expect(again.body).toContain(': connected');
  });
});
