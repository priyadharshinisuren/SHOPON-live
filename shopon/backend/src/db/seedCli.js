import { initializeDatabase } from './init.js';
import { getPool } from './pool.js';

try {
  await getPool();
  await initializeDatabase();
  console.log('Seed finished successfully.');
  process.exit(0);
} catch (err) {
  console.error('Seed failed:', err);
  process.exit(1);
}
