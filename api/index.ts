import 'dotenv/config';
import { createApp } from '../server/app.ts';
import { initServerMonitoring } from '../server/services/monitoring.ts';

initServerMonitoring();

const app = createApp();

export default app;
