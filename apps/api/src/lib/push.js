// Web Push (phone and desktop notifications), through the browser vendors' push
// services. Needs a VAPID key pair in the environment; without one, push is off and
// people still get in-app notifications.
import * as webpush from 'web-push';

const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT = 'mailto:team@foodloop.test' } = process.env;
const enabled = Boolean(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);
if (enabled) webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

export const pushEnabled = () => enabled;
export const publicKey = () => (enabled ? VAPID_PUBLIC_KEY : null);

/** Resolves 'sent', 'gone' (the browser unsubscribed: delete it) or 'failed'. Never throws. */
export async function sendPush(sub, payload) {
  if (!enabled) return 'failed';
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 60 * 60 });
    return 'sent';
  } catch (err) {
    if (err.statusCode === 404 || err.statusCode === 410) return 'gone';
    console.error('[push] send failed:', err.statusCode ?? err.message);
    return 'failed';
  }
}
