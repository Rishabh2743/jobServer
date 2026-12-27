import { loadConfig } from '../src/config/index.js';
import { openDb } from '../src/database/db.js';
import { createJobRepository } from '../src/modules/jobs/jobRepository.js';
import { createJobService } from '../src/modules/jobs/jobService.js';
import { createWorker } from '../src/modules/jobs/jobWorker.js';
import { createLogger } from '../src/shared/logger.js';

export function setup({ runJob = async () => {}, path = ':memory:' } = {}) {
  const clock = { time: 1_000_000 };
  const now = () => clock.time;
  const config = loadConfig();
  const logger = createLogger('silent');
  const db = openDb(path);
  const repository = createJobRepository(db);
  const service = createJobService({ repository, config, logger, now });
  const worker = createWorker({ repository, config, logger, runJob, now });
  const submit = (clientId = 'a') => service.submit({ client_id: clientId, payload: {} }).id;
  const status = (id) => service.getStatus(id).status;
  const run = async () => { worker.tick(); await worker.idle(); };
  return { clock, db, service, worker, logger, submit, status, run };
}

// A job that stays running until the test releases it
export function heldJobs() {
  const held = [];
  return {
    runJob: () => new Promise((resolve) => held.push(resolve)),
    releaseOne: () => held.shift()(),
    releaseAll: () => held.splice(0).forEach((resolve) => resolve()),
  };
}