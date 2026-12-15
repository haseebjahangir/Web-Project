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
});
