import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { setup } from './helpers.js';

// Runs "before", closes the database, then opens it again as a new process would
async function restart(t, before, options) {
  const dir = mkdtempSync(join(tmpdir(), 'jobs-'));
  const path = join(dir, 'jobs.db');
  const first = setup({ ...options, path });
  const result = await before(first);
  first.db.close();

  const second = setup({ path });
  t.after(async () => {
    await second.worker.stop();
    second.db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return { second, result };
}

describe('restart', () => {
  test('a running job runs again without losing an attempt', async (t) => {
    const { second, result: id } = await restart(
      t,
      ({ submit, worker }) => { const jobId = submit(); worker.tick(); return jobId; },
      { runJob: () => new Promise(() => {}) },
    );
    second.worker.start();
    await second.worker.idle();
    assert.deepEqual(second.service.getStatus(id), { id, status: 'done', attempts: 1 });
  });

  test('queued and done jobs are kept', async (t) => {
    const { second, result } = await restart(t, async ({ submit, run }) => {
      const done = submit();
      await run();
      return { done, queued: submit() };
    });
    assert.equal(second.status(result.done), 'done');
    assert.equal(second.status(result.queued), 'queued');
  });

  test('the retry delay is kept', async (t) => {
    const { second, result: id } = await restart(
      t,
      async ({ submit, run }) => { const jobId = submit(); await run(); return jobId; },
      { runJob: async () => { throw new Error('boom'); } },
    );
    await second.run();
    assert.equal(second.status(id), 'queued');
    second.clock.time += 1000;
    await second.run();
    assert.equal(second.status(id), 'done');
  });

  test('the rate limit is kept', async (t) => {
    const { second } = await restart(t, ({ submit }) => {
      for (let i = 0; i < 10; i += 1) submit();
    });
    assert.throws(() => second.submit(), { status: 429 });
  });
});