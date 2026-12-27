import assert from 'node:assert/strict';
import { once } from 'node:events';
import { describe, test } from 'node:test';
import { createApp } from '../src/app.js';
import { setup } from './helpers.js';

async function startApi(t, service) {
  const context = setup();
  const server = createApp({ service: service ?? context.service, logger: context.logger }).listen(0);
  await once(server, 'listening');
  t.after(() => server.close());
  const url = `http://localhost:${server.address().port}`;
  const post = (body, type = 'application/json') =>
    fetch(`${url}/jobs`, { method: 'POST', headers: { 'content-type': type }, body });
  return { url, post };
}

describe('API', () => {
  test('creates a job and returns its status', async (t) => {
    const { url, post } = await startApi(t);
    const created = await post('{"client_id":"a","payload":{}}');
    assert.equal(created.status, 202);
    const { id } = await created.json();
    const found = await (await fetch(`${url}/jobs/${id}`)).json();
    assert.deepEqual(found, { id, status: 'queued', attempts: 0 });
  });

  const invalid = {
    'missing client_id': '{"payload":1}',
    'empty client_id': '{"client_id":"","payload":1}',
    'blank client_id': '{"client_id":"   ","payload":1}',
    'numeric client_id': '{"client_id":5,"payload":1}',
    'client_id of 101 characters': JSON.stringify({ client_id: 'x'.repeat(101), payload: 1 }),
    'missing payload': '{"client_id":"a"}',
    'array body': '[]',
    'broken JSON': '{bad',
  };
  for (const [name, body] of Object.entries(invalid)) {
    test(`returns 400 for ${name}`, async (t) => {
      const { post } = await startApi(t);
      assert.equal((await post(body)).status, 400);
    });
  }

  for (const payload of [null, 0, false, '', []]) {
    test(`accepts payload ${JSON.stringify(payload)}`, async (t) => {
      const { post } = await startApi(t);
      assert.equal((await post(JSON.stringify({ client_id: 'a', payload }))).status, 202);
    });
  }

  test('accepts client_id of exactly 100 characters', async (t) => {
    const { post } = await startApi(t);
    const body = JSON.stringify({ client_id: 'x'.repeat(100), payload: 1 });
    assert.equal((await post(body)).status, 202);
  });

  test('returns 400 for a non-JSON content type', async (t) => {
    const { post } = await startApi(t);
    assert.equal((await post('hello', 'text/plain')).status, 400);
  });

  test('returns 413 for a body over 100kb', async (t) => {
    const { post } = await startApi(t);
    const body = JSON.stringify({ client_id: 'a', payload: 'x'.repeat(110_000) });
    assert.equal((await post(body)).status, 413);
  });

  test('returns 404 for an unknown job or route', async (t) => {
    const { url } = await startApi(t);
    assert.equal((await fetch(`${url}/jobs/nope`)).status, 404);
    assert.equal((await fetch(`${url}/nope`)).status, 404);
  });

  test('returns 500 without leaking internal details', async (t) => {
    const broken = { getStatus: () => { throw new Error('secret detail'); } };
    const { url } = await startApi(t, broken);
    const response = await fetch(`${url}/jobs/1`);
    assert.equal(response.status, 500);
    assert.doesNotMatch(await response.text(), /secret detail/);
  });
});