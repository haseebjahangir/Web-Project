// When the API serves the built app (production), its Content-Security-Policy
// must let the map load OpenStreetMap tiles and the photo picker show its preview.
import { describe, it, expect } from 'vitest';
import { as } from './helpers.js';

describe('security headers', () => {
  it('allow OpenStreetMap tiles and local blob previews as images', async () => {
    const res = await as(null).get('/impact');
    const imgSrc = res.headers['content-security-policy'].split(';').map((d) => d.trim()).find((d) => d.startsWith('img-src'));
    expect(imgSrc).toContain('https://*.tile.openstreetmap.org');
    expect(imgSrc).toContain('blob:');
    expect(imgSrc).toContain("'self'");
  });

  it('let the browser fetch the photo classifier model, and nothing else off-site', async () => {
    const res = await as(null).get('/impact');
    const connect = res.headers['content-security-policy'].split(';').map((d) => d.trim()).find((d) => d.startsWith('connect-src'));
    expect(connect.split(' ').slice(1).sort()).toEqual(["'self'", 'https://storage.googleapis.com', 'https://tfhub.dev', 'https://www.kaggle.com']);
  });
});
