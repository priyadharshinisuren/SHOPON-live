import pg from 'pg';
import { newDb } from 'pg-mem';
import { env } from '../config/env.js';

let activePool = null;
let dbMode = 'postgres';

export async function getPool() {
  if (activePool) return activePool;

  const pgPool = new pg.Pool({
    connectionString: env.databaseUrl,
    connectionTimeoutMillis: 2500,
  });

  try {
    await pgPool.query('SELECT 1');
    activePool = pgPool;
    dbMode = 'postgres';
    console.log('[DB] Connected to PostgreSQL');
    return activePool;
  } catch (err) {
    await pgPool.end().catch(() => {});
    if (env.pgFallback !== 'memory') {
      throw err;
    }
    console.warn(
      `[DB] PostgreSQL unreachable (${err.message}). Starting embedded pg-mem PostgreSQL engine.`
    );
    const memDb = newDb({ autoCreateForeignKeyIndices: true });
    memDb.public.registerFunction({
      name: 'now',
      returns: memDb.public.getType('timestamptz'),
      implementation: () => new Date(),
    });
    const { Pool: MemPool } = memDb.adapters.createPg();
    activePool = new MemPool();
    dbMode = 'pg-mem';
    return activePool;
  }
}

export function getDbMode() {
  return dbMode;
}

export async function query(text, params = []) {
  const pool = await getPool();
  return pool.query(text, params);
}

export async function resetPoolForTest() {
  if (activePool && typeof activePool.end === 'function') {
    await activePool.end().catch(() => {});
  }
  activePool = null;
}
