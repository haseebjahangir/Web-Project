import { createApp } from './app.js';
import { config } from './config.js';
import { startJobs } from './jobs/index.js';
import { ensureFreshDemo } from './lib/demoFresh.js';

const app = createApp();
app.listen(config.port, async () => {
  console.log(`FoodLoop API listening on http://localhost:${config.port}/api/v1`);
  if (config.demoMode && !config.isTest) {
    try {
      if (await ensureFreshDemo()) console.log('Demo data was stale, reloaded it.');
    } catch (err) {
      console.error('[demo] could not check demo data:', err.message);
    }
  }
  startJobs();
});
