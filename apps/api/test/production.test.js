// Production: one server answers both the API and the built React app.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { createApp } from '../src/app.js';

const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'foodloop-dist-'));
fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>FoodLoop</title><div id="root"></div>');
const app = createApp({ webDist: dist });

describe('serving the web app', () => {
  it('answers a page route like /browse with index.html', async () => {
    const res = await request(app).get('/browse');
    expect(res.status).toBe(200);
    expect(res.text).toContain('<div id="root">');
  });
  it('still answers the API under /api/v1', async () => {
    const res = await request(app).get('/api/v1/time');
    expect(res.status).toBe(200);
    expect(res.body.now).toBeTruthy();
  });
  it('an unknown API path is a JSON 404, not the web page', async () => {
    const res = await request(app).get('/api/v1/nothing-here');
    expect(res.status).toBe(404);
    expect(res.body.error).toBeTruthy();
  });
});
