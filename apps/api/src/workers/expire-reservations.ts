import { createDatabasePool } from '../infrastructure/database/pool.js';
import { releaseExpiredReservations } from '../modules/inventory/reservations.js';

const database = createDatabasePool();
if (!database) throw new Error('DATABASE_URL is required for reservation expiry job');
try {
  const released = await releaseExpiredReservations(database, 200);
  process.stdout.write(`Expired reservations released: ${released}\\n`);
} finally { await database.end(); }
