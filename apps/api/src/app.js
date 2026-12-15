import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { now } from './lib/clock.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { listingRouter } from './modules/listings/listing.routes.js';
import { reservationRouter } from './modules/allocation/reservation.routes.js';
import { taskRouter } from './modules/tasks/task.routes.js';
import { notificationRouter } from './modules/notifications/notification.routes.js';
import { templateRouter } from './modules/templates/template.routes.js';
import { demoRouter } from './modules/demo/demo.routes.js';
import { analyticsRouter } from './modules/analytics/analytics.routes.js';
import { adminRouter } from './modules/admin/admin.routes.js';
import { liveRouter } from './modules/live/live.routes.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: {
      // The live map loads OpenStreetMap tiles; the photo picker previews a local blob.
      directives: { 'img-src': ["'self'", 'data:', 'blob:', 'https://*.tile.openstreetmap.org'] },
    },
  }));
  app.use(cors({ origin: config.webOrigin, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use('/uploads', express.static(path.join(here, '..', 'uploads'), { fallthrough: false, index: false }));

  const api = express.Router();
  // Every response carries the server clock (including the demo offset), so
  // countdowns in the browser follow the server, not the device clock (NFR7).
  api.use((_req, res, next) => {
    res.set('X-Server-Time', now().toISOString());
    res.set('Cache-Control', 'no-store');
    next();
  });
  // The web app uses this to show countdowns from the server clock, not the device clock.
  api.get('/time', (_req, res) => res.json({ now: now().toISOString() }));
  api.use(authRouter, listingRouter, reservationRouter, taskRouter, notificationRouter, templateRouter, analyticsRouter, adminRouter, demoRouter, liveRouter);
  api.use(notFoundHandler);
  app.use('/api/v1', api);

  // In production the API also serves the built React app.
  const webDist = path.join(here, '..', '..', 'web', 'dist');
  if (config.isProduction && existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
