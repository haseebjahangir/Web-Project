// Food photos (#7): the upload endpoint and photos for seeded listings.
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { signToken } from '../src/middleware/auth.js';
import { app, resetDb, makeUser, makeListing } from './helpers.js';
import { resetClock } from '../src/lib/clock.js';
import { prisma } from '../src/lib/prisma.js';
import { seed, slugFor } from '../prisma/seed.js';

// The smallest valid PNG: 1×1, transparent.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const upload = (user, id, buf, name, type) =>
  request(app).post(`/api/v1/listings/${id}/image`).set('Authorization', `Bearer ${signToken(user)}`).attach('image', buf, { filename: name, contentType: type });

beforeEach(async () => {
  resetClock();
  await resetDb();
});

describe('listing photos', () => {
  it('rejects a text file with BAD_IMAGE', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p);
    const res = await upload(p, l.id, Buffer.from('not a picture'), 'notes.txt', 'text/plain');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_IMAGE');
  });

  it('stores a PNG and returns it as the listing photo', async () => {
    const p = await makeUser('PROVIDER');
    const l = await makeListing(p);
    const res = await upload(p, l.id, PNG, 'naan.png', 'image/png');
    expect(res.status).toBe(200);
    expect(res.body.listing.photo).toMatch(/^\/uploads\/.+\.png$/);
  });

  it('slugFor makes file names from titles', () => {
    expect(slugFor('Chicken biryani')).toBe('chicken-biryani');
    expect(slugFor('Chicken pulao (large trays)')).toBe('chicken-pulao-large-trays');
  });

  it('seed attaches a photo from prisma/seed-photos when one exists for a title', async () => {
    const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'prisma', 'seed-photos');
    const file = path.join(dir, 'kheer-cups.png');
    const existed = fs.existsSync(file);
    if (!existed) fs.writeFileSync(file, PNG);
    try {
      await seed(prisma);
      const kheer = await prisma.foodListing.findFirst({ where: { title: 'Kheer cups' } });
      expect(kheer.imageUrl).toMatch(/^\/uploads\/seed-kheer-cups\.png$/);
      const daal = await prisma.foodListing.findFirst({ where: { title: 'Daal chawal', status: 'ACTIVE' } });
      expect(daal.imageUrl).toBeNull();
    } finally {
      if (!existed) fs.unlinkSync(file);
    }
  });
});
