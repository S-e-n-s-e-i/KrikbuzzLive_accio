// Gives the rest of the app one small database object:
//   query(sql, params)  one statement, with parameters
//   exec(sql)           several statements, no parameters (migrations only)
//   transaction(work)   all of work's statements succeed, or none do
//   close()
//
// Production uses a real Postgres server through `pg`. Development and tests
// can use PGlite, which is Postgres itself compiled to run inside Node, so the
// same SQL runs in both and nobody has to install a database to run the tests.

export async function connectDatabase({ databaseUrl, databaseCaCert }) {
  if (databaseUrl) return connectPostgres(databaseUrl, databaseCaCert);
  return connectPglite('.data');
}

async function connectPostgres(databaseUrl, caCert) {
  const { default: pg } = await import('pg');

  const url = new URL(databaseUrl);
  const isLocal = ['localhost', '127.0.0.1'].includes(url.hostname);
  // Settings inside the URL would override the `ssl` option below, so drop them.
  url.searchParams.delete('sslmode');
  url.searchParams.delete('channel_binding');

  const pool = new pg.Pool({
    connectionString: url.toString(),
    // Encrypt, and check that we are really talking to our database server.
    ssl: isLocal ? false : { rejectUnauthorized: true, ca: caCert ?? undefined },
    max: 10,
    connectionTimeoutMillis: 10_000,
    query_timeout: 10_000, // give up on a stalled query, or the match would wait forever
  });
  // Hosted databases drop idle connections. Without this handler, that event
  // would crash the whole server. The pool opens a new connection by itself.
  pool.on('error', (error) => console.error('Idle database connection lost:', error.message));

  return {
    query: (sql, params) => pool.query(sql, params),
    exec: (sql) => pool.query(sql),
    close: () => pool.end(),
    async transaction(work) {
      const client = await pool.connect();
      let brokenConnection;
      try {
        await client.query('BEGIN');
        const result = await work({
          query: (sql, params) => client.query(sql, params),
          exec: (sql) => client.query(sql),
        });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch((rollbackError) => {
          brokenConnection = rollbackError;
        });
        throw error;
      } finally {
        client.release(brokenConnection); // a broken connection is not reused
      }
    },
  };
}

// Pass no folder to keep the database in memory, as the tests do.
export async function connectPglite(folder) {
  const { PGlite } = await import('@electric-sql/pglite');
  const pglite = await PGlite.create(folder);
  return {
    query: (sql, params) => pglite.query(sql, params),
    exec: (sql) => pglite.exec(sql),
    close: () => pglite.close(),
    transaction: (work) => pglite.transaction(work),
  };
}
