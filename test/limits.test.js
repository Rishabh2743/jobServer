import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { heldJobs, setup } from './helpers.js';

const fill = (submit, client = 'a') => Array.from({ length: 10 }, () => submit(client));

describe('rate limit', () => {
  test('rejects the 11th job', () => {
    const { submit } = setup();
    fill(submit);
    assert.throws(() => submit(), { status: 429, retryAfterSeconds: 60 });
  });

  test('is separate for each client', () => {
    const { submit } = setup();
    fill(submit, 'a');
    assert.ok(submit('b'));
  });

  test('cannot be bypassed with spaces around client_id', () => {
    const { submit } = setup();
    fill(submit, 'a');
    assert.throws(() => submit(' a '), { status: 429 });
  });

  test('reopens at exactly 60s, not 1ms earlier', () => {
    const { submit, clock } = setup();
    fill(submit);
    clock.time += 59_999;
    assert.throws(() => submit(), { status: 429, retryAfterSeconds: 1 });
    clock.time += 1;
    assert.ok(submit());
  });

  test('does not count rejected submissions', () => {
    const { submit, clock } = setup();
    fill(submit);
    clock.time += 30_000;
    for (let i = 0; i < 5; i += 1) assert.throws(() => submit(), { status: 429 });
    clock.time += 30_000;
    assert.equal(fill(submit).length, 10);
  });
});

describe('concurrency limit', () => {
  const running = (ids, status) => ids.filter((id) => status(id) === 'running').length;

  test('runs 2 per client and starts the next when one finishes', async () => {
    const jobs = heldJobs();
    const { submit, status, worker } = setup({ runJob: jobs.runJob });
    const ids = [submit(), submit(), submit()];
    const other = submit('b');

    worker.tick();
    assert.equal(running(ids, status), 2);
    assert.equal(status(other), 'running');

    jobs.releaseOne();
    await new Promise(setImmediate);
    worker.tick();
    assert.equal(running(ids, status), 2);

    jobs.releaseAll();
    await worker.idle();
  });

  test('never exceeds 20 running jobs in total', async () => {
    const jobs = heldJobs();
    const { submit, status, worker } = setup({ runJob: jobs.runJob });
    const ids = [];
    for (let i = 0; i < 15; i += 1) ids.push(submit(`c${i}`), submit(`c${i}`));

    worker.tick();
    assert.equal(running(ids, status), 20);

    jobs.releaseAll();
    await worker.idle();
  });
});