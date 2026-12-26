import { app } from './app.js';
import { connectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { repairRecords } from './modules/upkeep.js';
import { startAlerts } from './modules/operations/alerts.js';
import { startWorkflows } from './modules/automation/workflowManager.js';
import { closeStreams } from './modules/automation/stream.js';
import mongoose from 'mongoose';
try {
  await connectDatabase();
  await repairRecords();
  const stopAlerts = startAlerts();
  const stopWorkflows = startWorkflows();
  const server = app.listen(env.PORT, '127.0.0.1', () =>
    console.log(`Agri API listening at http://127.0.0.1:${env.PORT}`),
  );
  server.on('error', (error) => {
    console.error(error.message);
    process.exit(1);
  });
  const shutdown = () => {
    stopAlerts();
    // Open event streams would keep the server from closing.
    closeStreams();
    server.close(async () => {
      await stopWorkflows();
      await mongoose.disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
} catch (error) {
  console.error(`Startup failed: ${error.message}`);
  process.exit(1);
}
