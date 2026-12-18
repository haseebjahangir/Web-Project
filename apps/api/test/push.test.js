// The real Web Push module (alerts.test.js replaces it): loads, and without keys stays off safely.
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const apiDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('push without keys', () => {
  it('is off, has no public key, and sendPush reports failed instead of throwing', async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    const push = await import('../src/lib/push.js');
    expect(push.pushEnabled()).toBe(false);
    expect(push.publicKey()).toBeNull();
    expect(await push.sendPush({ endpoint: 'https://push.example/x', p256dh: 'a', auth: 'b' }, '{}')).toBe('failed');
  });

  it('loads under plain Node, as the server runs it (the test runner forgives import mistakes Node does not)', () => {
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', "const m = await import('./src/lib/push.js'); console.log(typeof m.sendPush)"], { cwd: apiDir, encoding: 'utf8', env: { ...process.env, VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '' } });
    expect(out.trim()).toBe('function');
  });
});
