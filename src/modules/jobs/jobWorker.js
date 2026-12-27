import { setTimeout as delay } from 'node:timers/promises';

// Simulated work: sleeps 1-5 seconds and fails 20% of the time
export function createSimulatedJob({ sleep = delay, random = Math.random } = {}) {
  return async () => {
    await sleep(1000 + Math.floor(random() * 4001));
    if (random() < 0.2) throw new Error('simulated failure');
  };
}

export function createWorker({ repository, config, logger, runJob, now = Date.now }) {
  const inFlight = new Set();
  let timer = null;

  function finish(job, error) {
    const context = { jobId: job.id, clientId: job.clientId, attempt: job.attempts };

    if (!error) {
      repository.markDone(job.id);
      logger.info('job done', context);
    } else if (job.attempts > config.maxRetries) {
      repository.markFailed(job.id);
      logger.error('job failed permanently', { ...context, error: error.message });
    } else {
      const delayMs = config.retryBaseMs * 2 ** (job.attempts - 1);
      repository.scheduleRetry(job.id, now() + delayMs);
      logger.warn('job will retry', { ...context, delayMs, error: error.message });
    }
  }

  async function execute(job) {
    logger.info('job started', { jobId: job.id, clientId: job.clientId, attempt: job.attempts });
    let failure = null;
    try {
      await runJob(JSON.parse(job.payload));
    } catch (error) {
      failure = error;
    }
    finish(job, failure);
  }

  // Starts every job that is allowed to run right now
  function tick() {
    while (inFlight.size < config.workerConcurrency) {
      const job = repository.claimNext(now(), config.perClientConcurrency);
      if (!job) return;

      const task = execute(job)
        // Only a database error reaches here; a restart will requeue the job
        .catch((error) => logger.error('could not save job result', { jobId: job.id, error: error.stack }))
        .finally(() => inFlight.delete(task));
      inFlight.add(task);
    }
  }

  function safeTick() {
    try {
      tick();
    } catch (error) {
      logger.error('worker tick failed', { error: error.stack });
    }
  }

  return {
    tick,
    idle: () => Promise.all(inFlight),
    start() {
      const recovered = repository.requeueRunning();
      if (recovered) logger.warn('requeued interrupted jobs', { count: recovered });
      timer = setInterval(safeTick, config.pollMs);
      safeTick();
    },
    async stop() {
      clearInterval(timer);
      await Promise.all(inFlight);
    },
  };
}