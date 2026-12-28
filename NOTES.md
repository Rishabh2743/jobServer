# Notes

## Approach
I split the service into a controller (HTTP), a service (validation and rate
limit), a repository (all SQL) and a worker (running and retries). Jobs are
stored in SQLite, so the queue and rate limit survive a restart. Tests pass in
a fake clock and job function, so retry delays are checked without waiting.

I used an AI assistant for much of the code and tests, then ran and checked
them myself. Some commits group work by layer rather than the order it was
written.

## Two decisions

### SQLite with a polling worker, not Redis and BullMQ
I rejected Redis because the reviewer would have to run a second service, and
the library would hide the limit and retry logic. The cost: it supports one
server process, and a job can start up to 200ms late.

### An interrupted attempt is not counted
On startup, `running` jobs return to `queued` and `attempts` is reduced by one.
I rejected counting the attempt, because a restart is not the job's fault.

## What is wrong or unfinished
- A job that crashes the process is requeued on every start, with no limit.
  This is the downside of the second decision.
- If saving a job's result fails, the job stays `running` and holds one of the
  client's two slots until a restart.
- A second server on the same database would requeue the first one's running
  jobs.
- `client_id` is not authenticated, so a new id avoids both client limits.
- Old jobs are never deleted.
- Shutdown signals and simultaneous HTTP requests are not tested.

## With another day
1. Give each running job a lease that expires, and count recoveries. This
   addresses the stuck job, crash loop and second server problems.
2. Add client authentication.
3. Delete finished jobs after a set period.
4. Test shutdown and concurrent submissions.

## Architecture and design

Request flow: `route → controller → service → repository → SQLite`. The worker
uses the same repository to pick up and update jobs.

| Part | Responsibility |
|---|---|
| Controller | HTTP requests and responses |
| Service | Input validation and rate limit |
| Repository | All SQL queries |
| Worker | Running jobs, retries and concurrency limits |
| Shared | Logger, error classes and middleware |

- Dependencies are passed into each part, so tests can replace the clock and job.
- Logs are one JSON object per line. Set the detail with `LOG_LEVEL`.
- Errors return `{"error": {"code", "message"}}`, without internal details on a 500.
- Settings come from environment variables, and invalid numbers stop startup.
- On `SIGINT` or `SIGTERM`, the worker waits for running jobs before exiting.

This is designed for a single server process. 