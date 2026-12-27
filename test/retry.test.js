import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createSimulatedJob } from '../src/modules/jobs/jobWorker.js';
import { setup } from './helpers.js';

const alwaysFail = async () => { throw new Error('boom'); };

describe('retries', () => {
  test('a successful job runs once', async () => {
    const { submit, service, run } = setup();
    const id = submit();
    await run();
    assert.deepEqual(service.getStatus(id), { id, status: 'done', attempts: 1 });
  });

  test('retries after 1s, 2s and 4s, then stops for good', async () => {
    const { submit, service, clock, run } = setup({ runJob: alwaysFail });
    const id = submit();
    await run();
    for (const [index, delayMs] of [1000, 2000, 4000].entries()) {
      clock.time += delayMs - 1;
      await run();
      assert.equal(service.getStatus(id).attempts, index + 1, 'retried too early');
      clock.time += 1;
      await run();
      assert.equal(service.getStatus(id).attempts, index + 2);
    }
    clock.time += 60_000;
    await run();
    assert.deepEqual(service.getStatus(id), { id, status: 'failed', attempts: 4 });
  });

  test('a job that succeeds on retry is done', async () => {
    let calls = 0;
    const { submit, service, clock, run } = setup({
      runJob: async () => { calls += 1; if (calls === 1) throw new Error('boom'); },
    });
    const id = submit();
    await run();
    clock.time += 1000;
    await run();
    assert.deepEqual(service.getStatus(id), { id, status: 'done', attempts: 2 });
  });

  test('a job waiting to retry does not hold a slot', async () => {
    const { submit, status, run } = setup({ runJob: alwaysFail });
    const ids = [submit(), submit(), submit()];
    await run();
    assert.deepEqual(ids.map(status), ['queued', 'queued', 'queued']);
  });
});

describe('simulated job', () => {
  const make = (values, slept) =>
    createSimulatedJob({ sleep: async (ms) => slept.push(ms), random: () => values.shift() });

  test('sleeps 1-5s and fails only below 0.2', async () => {
    const slept = [];
    await assert.rejects(make([0, 0.1999], slept)());
    await make([0.999999, 0.2], slept)();
    assert.deepEqual(slept, [1000, 5000]);
  });
});