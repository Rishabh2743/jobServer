# Rate-limited job queue

A small HTTP service that accepts jobs and runs them in the background, built with Node.js, Express and SQLite.

## Requirements

Node.js 22.13 or newer. An `ExperimentalWarning` about SQLite is expected on Node 22.

## Run

```
npm install
npm test
npm start
```

The server listens on http://localhost:3000.

## API

| Request | Success | Errors |
|---|---|---|
| `POST /jobs` | 202 `{"id": "..."}` | 400 invalid input, 413 body over 100kb, 429 rate limit |
| `GET /jobs/:id` | 200 `{"id", "status", "attempts"}` | 404 unknown job |

`status` is `queued`, `running`, `done` or `failed`.

### Example (bash)

```
curl -X POST http://localhost:3000/jobs -H "content-type: application/json" -d '{"client_id":"a","payload":{"n":1}}'
curl http://localhost:3000/jobs/JOB_ID
```

### Example (PowerShell)

```
$job = Invoke-RestMethod -Method Post http://localhost:3000/jobs -ContentType 'application/json' -Body '{"client_id":"a","payload":{"n":1}}'
Invoke-RestMethod "http://localhost:3000/jobs/$($job.id)"
```

## Behaviour

- Each client can have 2 jobs running at once, and can submit 10 jobs per 60 seconds.
- The service runs at most 20 jobs at once in total.
- A job sleeps for 1-5 seconds and fails 20% of the time.
- A failed job is retried up to 3 times, after 1s, 2s and 4s.
- Jobs are stored in `data/jobs.db`. Jobs interrupted by a crash run again on restart.

## Settings

Environment variables: `PORT`, `DB_PATH`, `LOG_LEVEL`, `RATE_LIMIT`, `PER_CLIENT_CONCURRENCY`, `WORKER_CONCURRENCY`, `MAX_RETRIES`, `RETRY_BASE_MS`, `POLL_MS`.

Run one server process per database.

## Structure

```
src/
  config/        settings
  database/      SQLite setup
  modules/jobs/  controller, service, repository, worker
  shared/        logger, errors, middleware
  app.js         Express app
  server.js      startup and shutdown
test/            API, limit, retry and restart tests
```
## Tests

Run all 35 tests:

```
npm test
```

`✔` means pass and `✖` means fail. A successful run ends with `fail 0`.

Run one file:

```
node --test test/api.test.js
node --test test/limits.test.js
node --test test/retry.test.js
node --test test/restart.test.js
```

| File | What it covers |
|---|---|
| `api.test.js` | Creating and reading jobs, invalid input, body size, 404 and 500 responses |
| `limits.test.js` | 10 jobs per minute, 2 running per client, 20 running in total |
| `retry.test.js` | 3 retries with delays of 1s, 2s and 4s, and the simulated job |
| `restart.test.js` | Running, queued, done, retrying and rate-limit state after a restart |

Tests control the clock and job results, so they don't wait for real retry delays. Shutdown signals and simultaneous HTTP requests are not tested.