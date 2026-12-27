export function createJobRepository(db) {
  const sql = {
    insert: db.prepare(
      'INSERT INTO jobs (id, client_id, payload, run_at, created_at) VALUES (?, ?, ?, ?, ?)'
    ),
    findById: db.prepare('SELECT id, status, attempts FROM jobs WHERE id = ?'),
    recent: db.prepare(
      `SELECT COUNT(*) AS count, MIN(created_at) AS oldest
         FROM jobs WHERE client_id = ? AND created_at > ?`
    ),
    // One statement picks and marks the job, so it cannot be claimed twice
    claim: db.prepare(
      `UPDATE jobs SET status = 'running', attempts = attempts + 1
        WHERE id = (
          SELECT j.id FROM jobs j
           WHERE j.status = 'queued' AND j.run_at <= ?
             AND (SELECT COUNT(*) FROM jobs r
                   WHERE r.client_id = j.client_id AND r.status = 'running') < ?
           ORDER BY j.run_at, j.created_at
           LIMIT 1)
      RETURNING id, client_id AS clientId, payload, attempts`
    ),
    done: db.prepare(`UPDATE jobs SET status = 'done' WHERE id = ?`),
    failed: db.prepare(`UPDATE jobs SET status = 'failed' WHERE id = ?`),
    retry: db.prepare(`UPDATE jobs SET status = 'queued', run_at = ? WHERE id = ?`),
    // An interrupted attempt never finished, so it is not counted
    recover: db.prepare(
      `UPDATE jobs SET status = 'queued', attempts = attempts - 1 WHERE status = 'running'`
    ),
  };

  return {
    insert({ id, clientId, payload, now }) {
      sql.insert.run(id, clientId, JSON.stringify(payload), now, now);
    },
    findById: (id) => sql.findById.get(id),
    recentSubmissions: (clientId, since) => sql.recent.get(clientId, since),
    claimNext: (now, perClientLimit) => sql.claim.get(now, perClientLimit),
    markDone: (id) => sql.done.run(id),
    markFailed: (id) => sql.failed.run(id),
    scheduleRetry: (id, runAt) => sql.retry.run(runAt, id),
    requeueRunning: () => Number(sql.recover.run().changes),
  };
}