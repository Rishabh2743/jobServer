import { createApp } from './app.js';
import { loadConfig } from './config/index.js';
import { openDb } from './database/db.js';
import { createJobRepository } from './modules/jobs/jobRepository.js';
import { createJobService } from './modules/jobs/jobService.js';
import { createSimulatedJob, createWorker } from './modules/jobs/jobWorker.js';
import { createLogger } from './shared/logger.js';

const config = loadConfig();
const logger = createLogger(config.logLevel);
const db = openDb(config.dbPath);
const repository = createJobRepository(db);
const service = createJobService({ repository, config, logger });
const worker = createWorker({ repository, config, logger, runJob: createSimulatedJob() });

const server = createApp({ service, logger }).listen(config.port, (error) => {
  if (error) {
    logger.error('server failed to start', { error: error.message });
    process.exit(1);
  }
  // Start the worker only once the port is ours, so a second copy cannot requeue live jobs
  worker.start();
  logger.info('server started', { port: config.port });
});

let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  logger.info('shutting down', { signal });
  server.close();
  await worker.stop();
  server.closeAllConnections();
  db.close();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));