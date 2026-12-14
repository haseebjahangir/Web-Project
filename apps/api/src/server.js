import { createApp } from './app.js';
import { config } from './config.js';
import { startJobs } from './jobs/index.js';

const app = createApp();
app.listen(config.port, () => {
  console.log(`FoodLoop API listening on http://localhost:${config.port}/api/v1`);
  startJobs();
});
